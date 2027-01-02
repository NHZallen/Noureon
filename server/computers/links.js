// The browsers of people's own computers that are joined to this server (the extension, docs/superpowers/specs/2027-01-02-browser-extension-design.md §4). The extension opens a stream and is told on it what
// to do, one action at a time; what came of it is posted back. Nothing of this is kept: a ticket and a link live in the memory of this process, and are gone when it starts anew (the extension then asks
// the page in its panel, which is signed in, for a new ticket).
//
// A ticket is for one person and one computer, and is good for this alone: it opens no chat, no file and no account.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { BrowserHostError } from '../browser-host-client.js';

export const TICKET_MS = 12 * 60 * 60 * 1000;
// A stream that broke (the computer changed its network) is waited for this long before an action fails.
const REJOIN_MS = 8_000;
const MAX_TICKETS_EACH = 8;

const hash = (token) => createHash('sha256').update(String(token || '')).digest('base64url');
const gone = () => new BrowserHostError('The browser of the user is not connected.', { status: 404, code: 'gone' });

export function createComputerLinks({ now = Date.now, rejoinMs = REJOIN_MS, makeToken = () => randomBytes(32).toString('base64url') } = {}) {
  const tickets = new Map(); // the hash of a token -> { userId, device, until }
  const links = new Map(); // person and computer -> its link
  const keyOf = (userId, device) => `${userId} ${device}`;

  const linkOf = (userId, device) => {
    const key = keyOf(userId, device);
    if (!links.has(key)) links.set(key, { stream: null, waiting: new Map(), joiners: new Set(), ended: new Set() });
    return links.get(key);
  };
  const who = (token) => {
    const ticket = tickets.get(hash(token));
    if (!ticket) return null;
    if (ticket.until <= now()) { tickets.delete(hash(token)); return null; }
    return ticket;
  };
  const end = (link, reason) => {
    for (const { reject } of link.waiting.values()) reject(gone());
    link.waiting.clear();
    for (const heard of [...link.ended]) heard(reason);
  };
  // The stream is there, or comes back in a moment.
  const joined = (link) => (link.stream ? Promise.resolve(true) : new Promise((resolve) => {
    const done = (value) => { clearTimeout(timer); link.joiners.delete(done); resolve(value); };
    const timer = setTimeout(() => done(false), rejoinMs);
    link.joiners.add(done);
  }));

  return {
    /** A ticket for the extension of a computer of this person. */
    admit(userId, device) {
      const own = [...tickets].filter(([, ticket]) => ticket.userId === userId);
      for (const [key, ticket] of own) if (ticket.until <= now()) tickets.delete(key);
      if (own.length >= MAX_TICKETS_EACH) tickets.delete(own[0][0]);
      const token = makeToken();
      tickets.set(hash(token), { userId, device, until: now() + TICKET_MS });
      return { ticket: token, expiresAt: now() + TICKET_MS };
    },
    knows: (token) => Boolean(who(token)),
    /** The extension listens: `send(message)` reaches it, `close()` ends a stream that a newer one of the same computer takes the place of. Returns what to call when the stream is over; null with a bad ticket. */
    join(token, { send, close }) {
      const ticket = who(token);
      if (!ticket) return null;
      const link = linkOf(ticket.userId, ticket.device);
      const before = link.stream;
      const stream = { send, close };
      link.stream = stream;
      before?.close();
      for (const done of [...link.joiners]) done(true);
      return () => { if (link.stream === stream) link.stream = null; };
    },
    /** What an action came to; false when nobody waits for it. */
    answer(token, id, result) {
      const ticket = who(token);
      const waiting = ticket && linkOf(ticket.userId, ticket.device).waiting.get(id);
      if (!waiting) return false;
      waiting.resolve(result);
      return true;
    },
    /** The person ended the work on their computer (Cancel in the bar of Chrome, the button of the panel). */
    endedByUser(token) {
      const ticket = who(token);
      if (ticket) end(linkOf(ticket.userId, ticket.device), 'user');
      return Boolean(ticket);
    },
    isJoined: (userId, device) => Boolean(links.get(keyOf(userId, device))?.stream),
    /** Every ticket of a computer is void and its stream closed. */
    drop(userId, device) {
      for (const [key, ticket] of tickets) if (ticket.userId === userId && ticket.device === device) tickets.delete(key);
      const link = links.get(keyOf(userId, device));
      links.delete(keyOf(userId, device));
      if (link) { link.stream?.close(); end(link, 'dropped'); }
    },
    /** The computer as a reply works it: `call(action, { wait })`, and `onEnded(heard)` (returns how to stop hearing). */
    of(userId, device) {
      return {
        there: () => joined(linkOf(userId, device)),
        async call(action, { wait = 60_000 } = {}) {
          const link = linkOf(userId, device);
          if (!(await joined(link))) throw gone();
          const id = randomUUID();
          let timer;
          try {
            const result = await new Promise((resolve, reject) => {
              timer = setTimeout(() => reject(new BrowserHostError('The browser did not answer in time.', { status: 504, code: 'timeout' })), wait);
              link.waiting.set(id, { resolve, reject });
              link.stream.send({ id, action });
            });
            if (result?.ok !== true) throw result?.code === 'gone' ? gone() : new BrowserHostError(String(result?.error || 'It did not work.').slice(0, 300), { status: 400, code: 'action_failed' });
            return result;
          } finally { clearTimeout(timer); link.waiting.delete(id); }
        },
        onEnded(heard) { const link = linkOf(userId, device); link.ended.add(heard); return () => link.ended.delete(heard); }
      };
    }
  };
}
