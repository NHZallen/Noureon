// The invite codes of the browser agent (design doc §9): each person with access has two codes to give away; whoever redeems one gets access and two codes. Used once, no end date.
// The accounts of BROWSER_ADMINS can make as many as they like (for the first people). Nothing of the tables goes to the pages but the person's own codes and whether they have access.
// They can also take access back (one person, or the person and everyone who came in through them) and give it again. Who came in through whom is read from the codes: a used code has its
// owner and the person who used it. A person whose access was taken back is one who used a code and has no row in `browser_access`; no other code lets them in.

import { randomInt } from 'node:crypto';
import { createRateLimiter } from './rate-limit.js';

export const CODES_PER_PERSON = 2;
// Wrong codes one person may try in an hour (a code has 32^8 possibilities: this is not about luck, it is about whoever tries a script).
export const WRONG_CODES_PER_HOUR = 10;
const MAX_PEOPLE = 1000;
// No 0, 1, I, O: a code is read out and typed.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SHAPE = /^NRN-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const USER_ID = /^[0-9a-f-]{36}$/i;

export class InviteError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'InviteError';
    this.code = code;
  }
}

export const makeCode = (pick = (n) => randomInt(n)) => {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[pick(ALPHABET.length)]).join('');
  return `NRN-${part()}-${part()}`;
};

export function createBrowserInvites({ db, now = () => new Date(), makeId = makeCode, wrongCodesPerHour = WRONG_CODES_PER_HOUR }) {
  const wrong = createRateLimiter({ limit: wrongCodesPerHour, windowMs: 3_600_000, now: () => now().getTime() });
  const checkUser = (userId) => { if (!USER_ID.test(String(userId || ''))) throw new InviteError('bad_user', 'That is not a person.'); };
  const mine = async (userId) => {
    const rows = await db.select('browser_invites', { filters: { owner_id: `eq.${userId}` }, select: 'code,redeemed_by,redeemed_at,created_at', order: 'created_at.asc', limit: 200 });
    return Array.isArray(rows) ? rows : [];
  };
  async function mint(userId, count) {
    const made = [];
    for (let i = 0; i < count; i += 1) {
      // A code that is already taken is only a collision: another is drawn.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = makeId();
        try {
          await db.insert('browser_invites', { code, owner_id: userId }, { returning: 'code' });
          made.push(code);
          break;
        } catch (error) {
          if (error?.code !== '23505' && error?.status !== 409) throw error;
        }
      }
    }
    return made;
  }
  // A used code stays used when the account that used it is deleted (the database then empties `redeemed_by`, not `redeemed_at`): otherwise the same code would let the next account in.
  const isUsed = (row) => Boolean(row.redeemed_by || row.redeemed_at);
  const usedCodes = async () => {
    const rows = await db.select('browser_invites', { filters: { redeemed_by: 'not.is.null' }, select: 'code,owner_id,redeemed_by,redeemed_at', order: 'redeemed_at.asc', limit: MAX_PEOPLE });
    return Array.isArray(rows) ? rows : [];
  };
  const usedBy = async (userId) => (await db.select('browser_invites', { filters: { redeemed_by: `eq.${userId}` }, select: 'code,redeemed_by', limit: 1 }))?.[0] || null;
  return {
    /** Whether this person was let in by a code. */
    async hasAccess(userId) {
      checkUser(userId);
      const rows = await db.select('browser_access', { filters: { user_id: `eq.${userId}` }, select: 'user_id', limit: 1 });
      return Array.isArray(rows) && rows.length > 0;
    },
    /** Whether this person's access was taken back: they came in with a code and have no access now. */
    async wasRevoked(userId) {
      checkUser(userId);
      return Boolean(await usedBy(userId)) && !(await this.hasAccess(userId));
    },
    /** For the people in charge: everyone who came in with a code, oldest first: [{ id, inviter (null: a code of the people in charge), since, revoked }]. */
    async people() {
      const [codes, rows] = await Promise.all([usedCodes(), db.select('browser_access', { select: 'user_id,created_at', order: 'created_at.asc', limit: MAX_PEOPLE })]);
      const access = new Map((Array.isArray(rows) ? rows : []).map((row) => [row.user_id, row]));
      const list = codes.map((row) => ({ id: row.redeemed_by, inviter: row.owner_id || null, since: row.redeemed_at || '', revoked: !access.has(row.redeemed_by) }));
      const listed = new Set(list.map((entry) => entry.id));
      // Somebody let in without a code (a row made by hand) is shown too.
      for (const [id, row] of access) if (!listed.has(id)) list.push({ id, inviter: null, since: row.created_at || '', revoked: false });
      return list;
    },
    /**
     * Takes access back, for this person or (`branch`) also for everyone who came in through them, however far down. The codes they have not given away stop working.
     * Resolves the ids of those who had access and lost it.
     */
    async revoke(userId, { branch = false } = {}) {
      checkUser(userId);
      const ids = [userId];
      if (branch) {
        const codes = await usedCodes();
        const seen = new Set(ids);
        for (let i = 0; i < ids.length; i += 1) for (const row of codes) if (row.owner_id === ids[i] && !seen.has(row.redeemed_by)) { seen.add(row.redeemed_by); ids.push(row.redeemed_by); }
      }
      const lost = [];
      for (const id of ids) {
        if (await this.hasAccess(id)) lost.push(id);
        await db.remove('browser_access', { user_id: `eq.${id}` });
        await db.remove('browser_invites', { owner_id: `eq.${id}`, redeemed_at: 'is.null' });
      }
      return lost;
    },
    /** Gives access again to a person it was taken from, with two codes to give away as before (the used ones count). */
    async restore(userId) {
      checkUser(userId);
      const came = await usedBy(userId);
      if (!came) throw new InviteError('bad_user', 'That person never came in with a code.');
      await db.upsert('browser_access', { user_id: userId, via_code: came.code }, { onConflict: 'user_id' });
      await mint(userId, Math.max(0, CODES_PER_PERSON - (await mine(userId)).length));
      return { ok: true };
    },
    /** The person's own codes (two are made the first time they are asked for, for a person with access), and which are used. */
    async codesOf(userId, { hasAccess }) {
      checkUser(userId);
      let rows = await mine(userId);
      if (hasAccess && rows.length === 0) { await mint(userId, CODES_PER_PERSON); rows = await mine(userId); }
      return rows.map((row) => ({ code: row.code, used: isUsed(row), usedAt: row.redeemed_at || null, usedById: row.redeemed_by || null }));
    },
    /** A code is redeemed: access for this person and two codes of their own. */
    async redeem(userId, text) {
      checkUser(userId);
      if (wrong.remaining(userId) === 0) throw new InviteError('too_many', 'Too many wrong codes. Try again in an hour.');
      try {
        return await this.redeemOnce(userId, text);
      } catch (error) {
        if (error instanceof InviteError && (error.code === 'invalid_code' || error.code === 'own_code')) wrong.take(userId);
        throw error;
      }
    },
    async redeemOnce(userId, text) {
      const code = String(text || '').trim().toUpperCase();
      if (!SHAPE.test(code)) throw new InviteError('invalid_code', 'That is not an invite code.');
      if (await this.hasAccess(userId)) throw new InviteError('already', 'You already have access.');
      if (await usedBy(userId)) throw new InviteError('revoked', 'Your access to the browser agent was taken back.');
      const rows = await db.select('browser_invites', { filters: { code: `eq.${code}` }, select: 'code,owner_id,redeemed_by,redeemed_at', limit: 1 });
      const found = rows?.[0];
      if (!found || isUsed(found)) throw new InviteError('invalid_code', 'That code cannot be used.');
      if (found.owner_id === userId) throw new InviteError('own_code', 'You cannot use your own code.');
      // Taken only if it is still free: two people with the same code, only one gets it.
      const taken = await db.update('browser_invites', { code: `eq.${code}`, redeemed_at: 'is.null' }, { redeemed_by: userId, redeemed_at: now().toISOString() }, { returning: 'code' });
      if (!Array.isArray(taken) || taken.length === 0) throw new InviteError('invalid_code', 'That code cannot be used.');
      await db.upsert('browser_access', { user_id: userId, via_code: code }, { onConflict: 'user_id' });
      await mint(userId, CODES_PER_PERSON);
      return { ok: true };
    },
    /** For the people in charge: codes that belong to nobody (to give to the first people). */
    async mintLoose(count) {
      const wanted = Math.min(20, Math.max(1, Math.floor(Number(count)) || 1));
      const made = [];
      for (let i = 0; i < wanted; i += 1) {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const code = makeId();
          try {
            await db.insert('browser_invites', { code }, { returning: 'code' });
            made.push(code);
            break;
          } catch (error) {
            if (error?.code !== '23505' && error?.status !== 409) throw error;
          }
        }
      }
      return made;
    }
  };
}
