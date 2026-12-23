// The people of the browser agent on the page of the admin (browser-admin-page.js): who may use it and who came in through whom, taking access back (one person, or the person and everyone who came in
// through them) and giving it again. The server decides who may ask (server/browser-account-routes.js); the addresses are shown to the people in charge only.

const el = (document, tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

/** The people in the order of the tree: each under the one who invited them, with how deep they are and how many (still with access) came in through them, however far down. */
export function peopleTree(people) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const under = new Map();
  for (const person of people) {
    const parent = byId.has(person.inviter) && person.inviter !== person.id ? person.inviter : '';
    under.set(parent, [...(under.get(parent) || []), person]);
  }
  const out = [];
  const seen = new Set();
  const walk = (person, depth) => {
    if (seen.has(person.id)) return 0;
    seen.add(person.id);
    const entry = { ...person, depth, below: 0 };
    out.push(entry);
    for (const child of under.get(person.id) || []) entry.below += walk(child, depth + 1);
    return entry.below + (person.revoked ? 0 : 1);
  };
  for (const person of under.get('') || []) walk(person, 0);
  for (const person of people) walk(person, 0); // a ring of invitations cannot come from the server, but nobody is left out
  return out;
}

/** Draws the card into `card` and fills it; resolves when the list is there. */
export async function drawBrowserPeople({ document, text, card, serverClient, language = 'en' }) {
  const list = el(document, 'ul', 'sp-people');
  const note = el(document, 'p', 'sp-note');
  note.setAttribute('role', 'status');
  card.append(list, note);
  const button = (label, className = '') => { const node = el(document, 'button', `sp-btn ${className}`.trim(), label); node.type = 'button'; return node; };
  const day = (value) => { const date = new Date(value || ''); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(language, { dateStyle: 'medium' }); };
  let asking = '';
  let people = [];

  const act = async (row, call, done) => {
    for (const node of row.querySelectorAll('button')) node.disabled = true;
    const result = await call();
    asking = '';
    await load();
    note.textContent = result.ok ? done(result) : text('failed');
  };

  function draw() {
    list.replaceChildren(...peopleTree(people).map((person) => {
      const row = el(document, 'li', `sp-person${person.revoked ? ' is-out' : ''}`);
      row.style.setProperty('--depth', String(Math.min(person.depth, 4)));
      const words = el(document, 'div', 'sp-person-words');
      words.append(el(document, 'span', 'sp-person-name', person.email || text('noEmail')));
      const facts = [person.inviter ? text('invitedBy', { who: person.inviterEmail || text('noEmail') }) : text('invitedByAdmin'), day(person.since), person.below ? text('invitedCount', { n: person.below }) : '', person.revoked ? text('isRevoked') : ''];
      words.append(el(document, 'span', 'sp-person-facts', facts.filter(Boolean).join(' · ')));
      const actions = el(document, 'div', 'sp-report-row');
      if (person.revoked) {
        const back = button(text('restore'));
        back.addEventListener('click', () => act(row, () => serverClient.restorePerson(person.id), () => text('restored')));
        actions.append(back);
      } else if (person.fixed) {
        actions.append(el(document, 'span', 'sp-person-facts', text('isFixed')));
      } else if (asking === person.id) {
        const done = (result) => text('revoked', { n: result.revoked });
        const one = button(text(person.below ? 'revokeOne' : 'revokeSure'), 'is-danger');
        one.addEventListener('click', () => act(row, () => serverClient.revokePerson(person.id, false), done));
        actions.append(one);
        if (person.below) {
          const all = button(text('revokeBranch', { n: person.below }), 'is-danger');
          all.addEventListener('click', () => act(row, () => serverClient.revokePerson(person.id, true), done));
          actions.append(all);
        }
        const cancel = button(text('cancel'));
        cancel.addEventListener('click', () => { asking = ''; draw(); });
        actions.append(cancel);
      } else {
        const take = button(text('revoke'));
        take.addEventListener('click', () => { asking = person.id; note.textContent = ''; draw(); });
        actions.append(take);
      }
      row.append(words, actions);
      return row;
    }));
  }

  async function load() {
    const result = await serverClient.listPeople();
    if (!result.ok) { note.textContent = text('failed'); return; }
    people = result.people;
    note.textContent = people.length ? '' : text('nobody');
    draw();
  }
  await load();
}
