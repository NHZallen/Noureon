// The connectors part (連接器) of the Extensions page (docs/superpowers/specs/2026-10-10-mcp-connectors-design.md; the look is set C of the owner's choice). With a hundred of
// them the list opens as a front page (layout B of the owner's choice, NOU-298): a few that many people use, then the groups with how many each has; a group opens its own list,
// and a search looks through all of them. Each row has the connector's mark, its words and, at the right, "Connected" or "Connect ›". Choosing a connector that is not
// connected opens a sheet that says what will happen (and, where the service allows it, lets the person choose a read-only login), then the whole page goes to the
// service's login (not a pop-up: a phone blocks them) and comes back to /connectors. A connected connector is shown under Mine: its access, and its tools in two
// groups, reading and writing, each with one setting for the group (allow, ask, refuse) and a list that sets each tool apart. Whatever the person sets stands.
// Everything a service says (a tool's description) is put in as text, never as markup.

import { CONNECTORS, CONNECTOR_CATEGORIES, defaultLoginMode, getConnector, hasReadonlyLogin } from '../../../data/connector-catalog.js';
import { connectorMark } from './connector-mark.js';
import { connectorDescription, connectorDetails, connectorExamples, connectorWords, loadConnectorWords } from './connector-words.js';
import { disconnectConnector, listConnectors, refreshConnector, requestWaitlist, saveToolStates, startConnector } from '../../runtime/connector/connectors-client.js';

const WAITLIST_EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const STATES = Object.freeze(['allow', 'ask', 'deny']);
const STATE_KEYS = Object.freeze({ allow: 'connectorStateAllow', ask: 'connectorStateAsk', deny: 'connectorStateDeny' });
const DEFAULT_STATE = Object.freeze({ read: 'allow', write: 'ask' });
// The front page's first rows: the ones most people have an account with.
const FEATURED = Object.freeze(['google', 'notion', 'github', 'dropbox']);
const CHEVRON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/**
 * `t(key, values)` gives the words; `getLanguage()` the language; `redraw()` asks the page to draw its list again; `showNotification(text, kind)` says something.
 * Returns { draw(view) -> nodes, load(), handleReturn(search) -> { goMine }, state }.
 */
export function createConnectorsPart({ document, win, t, getLanguage, getAccountReady = () => true, getAccountKnown = () => true, redraw = () => {}, showNotification = () => {} }) {
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  // What the server says: { status: 'idle' | 'loading' | 'ready' | 'failed', byId: Map(id -> { id, status, mode, tools, error }) }.
  // `openMine`: the permissions of a connection the person opened under Mine (folded at first); `openPerms`: the ones opened in the settings (folded at first); `expanded`: the rows of the list opened in place.
  const words = () => connectorWords(getLanguage());
  const state = { status: 'idle', byId: new Map(), openGroups: new Set(), openMine: new Set(), openPerms: new Set(), expanded: new Set(), frontScroll: 0, confirming: null, sheet: null, asked: new Set(), asking: new Set(), waitlistEmail: new Map() };
  const connectionOf = (id) => state.byId.get(id) || { id, status: 'none', mode: getConnector(id) ? defaultLoginMode(getConnector(id)) : 'readwrite', tools: [], error: '', access: 'open' };

  const load = async () => {
    if (state.status === 'loading' || !getAccountReady()) return;
    // The page is drawing (it asked for this): it shows "Loading" itself, and draws again when the answer is here.
    state.status = 'loading';
    const result = await listConnectors();
    if (result.ok) {
      state.byId = new Map(result.connectors.map((entry) => [entry.id, entry]));
      state.status = 'ready';
    } else state.status = 'failed';
    redraw();
  };

  // ----- coming back from the service's login: /connectors?connector=linear&connected=1, or &connector_error=denied
  const handleReturn = (search = '') => {
    const params = new URLSearchParams(search);
    const id = params.get('connector') || '';
    const error = params.get('connector_error') || '';
    const connected = params.get('connected') === '1';
    if (!id && !error) return { goMine: false };
    const connector = CONNECTORS.find((entry) => entry.id === id);
    if (connected && connector) showNotification(t('connectorConnected_notice', { name: connector.name }), 'success');
    else if (error) {
      const known = ['denied', 'expired', 'bad_state', 'busy'].includes(error);
      // What the service answered (its code and few words), when the login could not be finished: for the person to read, as when a login cannot begin.
      const detail = known ? '' : String(params.get('connector_detail') || '').replace(/[^\x20-\x7E]/g, '').slice(0, 200);
      const text = t(known ? `connectorErr_${error}` : 'connectorErr_failed');
      showNotification(detail ? `${text} (${detail})` : text, 'error');
    }
    try {
      win.history?.replaceState(win.history.state, '', '/connectors');
    } catch { /* the address stays */ }
    // The list is read again: the connection is new.
    state.status = 'idle';
    return { goMine: connected };
  };

  // ----- the sheet that begins a login
  let leavePageshow = null;
  const closeSheet = () => {
    state.sheet?.remove();
    state.sheet = null;
    leavePageshow?.();
    leavePageshow = null;
  };
  const segmented = (options, current, onPick, label) => {
    const box = make('div', 'cs-seg');
    box.setAttribute('role', 'group');
    if (label) box.setAttribute('aria-label', label);
    for (const [value, text] of options) {
      const item = make('button', 'cs-seg-item', text);
      item.type = 'button';
      item.setAttribute('aria-pressed', String(value === current));
      item.addEventListener('click', () => { if (value !== current) onPick(value); });
      box.append(item);
    }
    return box;
  };
  // A connector that is for some accounts only: this one is not among them, so it asks to be let in (a mail goes to us) instead of connecting.
  // It also asks which account of the service the person will log in with (for Google: the address that goes into the test users of the application; it need not be the one of the Noureon account).
  const askWaitlist = async (connector, email) => {
    if (state.asked.has(connector.id) || state.asking.has(connector.id)) return;
    if (!WAITLIST_EMAIL.test(String(email || '').trim())) {
      showNotification(t('connectorWaitlistEmailInvalid'), 'error');
      return;
    }
    state.asking.add(connector.id);
    redraw();
    const result = await requestWaitlist(connector.id, email);
    state.asking.delete(connector.id);
    if (result.ok) state.asked.add(connector.id);
    else showNotification(t(result.detail === 'invalid_email' ? 'connectorWaitlistEmailInvalid' : 'connectorWaitlistFailed'), 'error');
    redraw();
  };
  const openSheet = (connector, { mode = defaultLoginMode(connector), switching = false } = {}) => {
    closeSheet();
    let chosen = mode;
    const backdrop = make('div', 'cs-dialog-backdrop');
    const dialog = make('div', 'cs-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', t('connectorSheetTitle', { name: connector.name }));
    const body = make('div', 'cs-dialog-body');
    const failure = make('p', 'cs-dialog-error');
    failure.hidden = true;
    const goLabel = () => t(connector.login === 'none' ? 'connectorAdd' : 'connectorSheetGo');
    const go = make('button', 'cs-button cs-button-primary', goLabel());
    go.type = 'button';
    const cancel = make('button', 'cs-button', t('connectorCancel'));
    cancel.type = 'button';
    const drawBody = () => {
      const nodes = [make('h2', 'cs-dialog-title', t('connectorSheetTitle', { name: connector.name })), make('p', 'cs-dialog-text', connectorDescription(words(), connector))];
      // A service that asks for no login has nothing to choose and nothing to go to.
      const open = connector.login === 'none';
      if (open) nodes.push(make('p', 'cs-dialog-note', t('connectorOpenNote', { name: connector.name })));
      else if (hasReadonlyLogin(connector)) {
        nodes.push(make('strong', 'cs-dialog-label', t('connectorScopeTitle')));
        nodes.push(segmented([['readonly', t('connectorScopeReadonly')], ['readwrite', t('connectorScopeReadwrite')]], chosen, (value) => { chosen = value; drawBody(); }));
      } else nodes.push(make('p', 'cs-dialog-note', t('connectorScopeFixed')));
      if (!open) nodes.push(make('p', 'cs-dialog-note', switching ? t('connectorScopeSwitch') : t('connectorSheetNote', { name: connector.name })));
      nodes.push(make('p', 'cs-dialog-note', t('connectorSheetPrivacy')));
      body.replaceChildren(...nodes);
    };
    drawBody();
    const actions = make('div', 'cs-dialog-actions');
    actions.append(cancel, go);
    dialog.append(body, failure, actions);
    backdrop.append(dialog);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) closeSheet(); });
    cancel.addEventListener('click', closeSheet);
    // The person may come back from the service's page with the browser's back button: the page is then shown as it was left (a "Going there…" button that
    // cannot be pressed). It is put back, and "Cancel" is never disabled, so the sheet can always be closed.
    const reset = () => {
      go.disabled = false;
      go.textContent = goLabel();
    };
    win.addEventListener?.('pageshow', reset);
    leavePageshow = () => win.removeEventListener?.('pageshow', reset);
    go.addEventListener('click', async () => {
      go.disabled = true;
      go.textContent = t(connector.login === 'none' ? 'connectorAdding' : 'connectorSheetBusy');
      failure.hidden = true;
      const result = await startConnector(connector.id, chosen);
      if (result.ok && result.connected) {
        // Connected at once (no login): the list is read again.
        closeSheet();
        showNotification(t('connectorConnected_notice', { name: connector.name }), 'success');
        state.status = 'idle';
        redraw();
        return;
      }
      if (result.ok) {
        // The whole page goes to the service (a pop-up would be blocked on a phone) and comes back to /connectors.
        win.location.assign(result.url);
        return;
      }
      reset();
      // The reason the service gave (an error code and a status, nothing else) is added, so that a service that refuses us can be told from one that is down.
      failure.textContent = result.detail ? `${t('connectorSheetFailed')} (${result.detail})` : t('connectorSheetFailed');
      failure.hidden = false;
    });
    (document.querySelector('.cs') || document.body).append(backdrop);
    state.sheet = backdrop;
    go.focus?.({ preventScroll: true });
  };

  // ----- the tools: the settings are changed here at once and kept by the server (a failure puts them back)
  const setStates = async (connectorId, names, value) => {
    const connection = connectionOf(connectorId);
    const before = new Map(connection.tools.map((tool) => [tool.name, { state: tool.state, changed: tool.changed }]));
    const chosen = new Set(names);
    for (const tool of connection.tools) if (chosen.has(tool.name)) { tool.state = value; tool.changed = false; }
    redraw();
    const result = await saveToolStates(connectorId, Object.fromEntries(names.map((name) => [name, value])));
    if (!result.ok) {
      for (const tool of connection.tools) if (before.has(tool.name)) Object.assign(tool, before.get(tool.name));
      showNotification(t('connectorSaveFailed'), 'error');
      redraw();
    }
  };

  const groupState = (tools, kind) => {
    const counts = new Map();
    for (const tool of tools) counts.set(tool.state, (counts.get(tool.state) || 0) + 1);
    const best = Math.max(0, ...counts.values());
    // The state most of the tools are in; a tie goes to the default of the group.
    const tied = STATES.filter((value) => counts.get(value) === best);
    return tied.includes(DEFAULT_STATE[kind]) ? DEFAULT_STATE[kind] : tied[0] || DEFAULT_STATE[kind];
  };

  const stateButtons = (current, onPick) => segmented(STATES.map((value) => [value, t(STATE_KEYS[value])]), current, onPick);

  const toolRow = (connector, tool) => {
    const item = make('div', 'cs-tool');
    const text = make('div', 'cs-tool-text');
    text.append(make('code', 'cs-tool-name', tool.name));
    if (tool.description) text.append(make('span', 'cs-tool-desc', tool.description));
    if (tool.changed) text.append(make('span', 'cs-tool-changed', t('connectorChanged')));
    item.append(text, stateButtons(tool.state, (value) => setStates(connector.id, [tool.name], value)));
    return item;
  };

  const group = (connector, connection, kind) => {
    const tools = connection.tools.filter((tool) => tool.kind === kind);
    if (!tools.length) return null;
    const settled = tools.filter((tool) => !tool.changed);
    const current = groupState(settled.length ? settled : tools, kind);
    const differs = tools.filter((tool) => tool.state !== current).length;
    const key = `${connector.id}:${kind}`;
    const open = state.openGroups.has(key);
    const box = make('section', 'cs-conn-card cs-group');
    const head = make('div', 'cs-group-head');
    head.append(make('h3', 'cs-group-title', `${t(kind === 'read' ? 'connectorGroupRead' : 'connectorGroupWrite')} (${tools.length})`));
    // A tool that is new or changed is not set by the group: the person looks at it on its own.
    head.append(stateButtons(current, (value) => setStates(connector.id, settled.map((tool) => tool.name), value)));
    const toggle = make('button', 'cs-group-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.append(make('span', '', `${t('connectorIndividual')}${differs ? ` (${t('connectorDiffers', { count: differs })})` : ''}`));
    const arrow = make('span', 'cs-group-arrow');
    arrow.innerHTML = CHEVRON;
    toggle.append(arrow);
    toggle.addEventListener('click', () => {
      if (state.openGroups.has(key)) state.openGroups.delete(key);
      else state.openGroups.add(key);
      redraw();
    });
    box.append(head, toggle);
    if (open) {
      const rows = make('div', 'cs-tools');
      for (const tool of tools) rows.append(toolRow(connector, tool));
      box.append(rows);
    }
    return box;
  };

  const mark = (connector) => {
    const node = make('div', 'cs-mark cs-conn-mark');
    node.append(connectorMark(document, connector, { size: 30 }));
    return node;
  };

  // A connection under Mine: who, the access, the tools.
  const card = (connector) => {
    const connection = connectionOf(connector.id);
    const needsLogin = connection.status === 'needs_login';
    const box = make('article', 'cs-conn');
    box.dataset.connectorId = connector.id;
    const head = make('div', 'cs-conn-head');
    const who = make('div', 'cs-conn-who');
    who.append(make('strong', 'cs-conn-name', connector.name));
    who.append(make('span', `cs-conn-status${needsLogin ? ' is-warning' : ''}`, t(needsLogin ? 'connectorNeedsLogin' : 'connectorConnected')));
    const side = make('div', 'cs-conn-side');
    if (needsLogin) {
      const again = make('button', 'cs-button cs-button-primary', t('connectorReconnect'));
      again.type = 'button';
      again.addEventListener('click', () => openSheet(connector, { mode: connection.mode }));
      side.append(again);
    }
    if (state.confirming === connector.id) {
      const sure = make('button', 'cs-button cs-button-danger', t('connectorDisconnectSure'));
      sure.type = 'button';
      sure.addEventListener('click', async () => {
        sure.disabled = true;
        const result = await disconnectConnector(connector.id);
        state.confirming = null;
        if (result.ok) {
          state.byId.delete(connector.id);
          showNotification(t('connectorDisconnected_notice', { name: connector.name }), 'success');
        } else showNotification(t('connectorSaveFailed'), 'error');
        redraw();
      });
      const no = make('button', 'cs-button', t('connectorCancel'));
      no.type = 'button';
      no.addEventListener('click', () => { state.confirming = null; redraw(); });
      side.append(sure, no);
    } else {
      const off = make('button', 'cs-button', t('connectorDisconnect'));
      off.type = 'button';
      off.addEventListener('click', () => { state.confirming = connector.id; redraw(); });
      side.append(off);
    }
    head.append(mark(connector), who, side);
    box.append(head);

    // The permissions fold and unfold (folded at first under Mine, as in the settings).
    const key = `${connector.id}`;
    const open = state.openMine.has(key);
    box.append(foldable({ title: t('connectorPermissions'), open, onToggle: () => { if (state.openMine.has(key)) state.openMine.delete(key); else state.openMine.add(key); redraw(); }, body: () => permissionBody(connector, connection) }));
    return box;
  };

  // What the person sets for one connection: the access, the tools in two groups, the refresh. Used under Mine and in the Permissions tab of the settings.
  const permissionBody = (connector, connection) => {
    const needsLogin = connection.status === 'needs_login';
    const nodes = [];
    // The access: where the service lets the login itself be read-only, the person may choose; changing it is a new login.
    const scope = make('section', 'cs-conn-card');
    scope.append(make('h3', 'cs-group-title', t('connectorScopeTitle')));
    if (hasReadonlyLogin(connector)) {
      scope.append(segmented([['readonly', t('connectorScopeReadonly')], ['readwrite', t('connectorScopeReadwrite')]], connection.mode, (value) => openSheet(connector, { mode: value, switching: true })));
    } else scope.append(make('p', 'cs-conn-note', t('connectorScopeFixed')));
    nodes.push(scope);
    if (needsLogin) return nodes;
    const groups = [group(connector, connection, 'read'), group(connector, connection, 'write')].filter(Boolean);
    if (groups.length) nodes.push(...groups);
    else nodes.push(make('p', 'cs-conn-note', t('connectorNoTools')));
    const refresh = make('button', 'cs-link cs-conn-refresh', t('connectorRefresh'));
    refresh.type = 'button';
    refresh.addEventListener('click', async () => {
      refresh.disabled = true;
      const result = await refreshConnector(connector.id);
      if (result.ok && result.connector) {
        state.byId.set(connector.id, result.connector);
        showNotification(t('connectorRefreshed', { name: connector.name }), 'success');
      } else showNotification(result.detail ? `${t('connectorSaveFailed')} (${result.detail})` : t('connectorSaveFailed'), 'error');
      redraw();
    });
    nodes.push(refresh);
    return nodes;
  };

  // A header that folds and unfolds what is under it (the body is made only while it is open).
  const foldable = ({ title, open, onToggle, body, status = '', icon = null }) => {
    const box = make('section', `cs-fold${open ? ' is-open' : ''}`);
    const head = make('button', 'cs-fold-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', String(open));
    head.append(...[].concat(icon || []), make('span', 'cs-fold-title', title));
    if (status) head.append(status);
    const arrow = make('span', 'cs-fold-arrow');
    arrow.innerHTML = CHEVRON;
    head.append(arrow);
    head.addEventListener('click', onToggle);
    box.append(head);
    if (open) box.append(...[].concat(body()));
    return box;
  };

  // A row of the list of all the connectors.
  // The line that asks which account of the service the person will log in with, and sends the request (what the person typed is kept when the list is drawn again).
  const waitlistForm = (connector) => {
    const form = make('form', 'cs-waitlist');
    form.noValidate = true;
    const input = make('input', 'cs-waitlist-input');
    input.type = 'email';
    input.autocomplete = 'email';
    input.value = state.waitlistEmail.get(connector.id) || '';
    input.placeholder = t('connectorWaitlistEmailPlaceholder');
    input.setAttribute('aria-label', t('connectorWaitlistEmailLabel', { name: connector.name }));
    input.addEventListener('input', () => state.waitlistEmail.set(connector.id, input.value));
    const send = make('button', 'cs-button cs-button-primary', t('connectorWaitlist'));
    send.type = 'submit';
    send.disabled = state.asking.has(connector.id);
    form.append(input, send);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void askWaitlist(connector, input.value);
    });
    return form;
  };

  const row = (connector, { onShowMine }) => {
    const connection = connectionOf(connector.id);
    const connected = connection.status !== 'none';
    const element = make('div', `cs-row cs-connector${connected ? ' is-added' : ''}`);
    element.dataset.connectorId = connector.id;
    const text = make('button', 'cs-text');
    text.type = 'button';
    const name = make('span', 'cs-name');
    name.append(make('span', 'cs-name-text', connector.name));
    text.append(name, make('span', 'cs-desc', connectorDescription(words(), connector)));
    const action = make('div', 'cs-action');
    // A service that has not yet approved Noureon (Vercel): it is said so, and no login begins.
    const pending = Boolean(connector.pending) && !connected;
    const waiting = !connected && !pending && connection.access === 'waitlist' && Boolean(connector.waitlist);
    if (pending) action.append(make('span', 'cs-pending', t('connectorPending')));
    else if (waiting) action.append(make('span', state.asked.has(connector.id) ? 'cs-pending' : 'cs-connect', state.asked.has(connector.id) ? t('connectorWaitlistSent') : t('connectorWaitlist')));
    else if (connected) {
      const needs = connection.status === 'needs_login';
      action.append(make('span', `cs-conn-status${needs ? ' is-warning' : ''}`, t(needs ? 'connectorNeedsLogin' : 'connectorConnected')));
    } else {
      const connect = make('span', 'cs-connect', t(connector.login === 'none' ? 'connectorAdd' : 'connectorConnect'));
      const chevron = make('span', 'cs-connect-arrow');
      chevron.innerHTML = CHEVRON;
      connect.append(chevron);
      action.append(connect);
    }
    const main = make('div', 'cs-row-main');
    main.append(mark(connector), text, action);
    // What it is for: a few words about what it can do, and requests to try (the same in every state). The settings of its tools are under Mine and in the settings.
    const more = make('div', 'cs-more');
    const inner = make('div', 'cs-more-inner');
    more.append(inner);
    const fill = () => {
      const nodes = [make('p', 'cs-about', connectorDetails(words(), connector, getLanguage()))];
      const examples = connectorExamples(words(), connector);
      if (examples.length) {
        const box = make('div', 'cs-examples');
        box.append(make('h3', 'cs-examples-title', t('connectorExamplesTitle')));
        const listing = make('ul', 'cs-examples-list');
        for (const example of examples) listing.append(make('li', '', example));
        box.append(listing);
        nodes.push(box);
      }
      if (pending) nodes.push(make('p', 'cs-pending-note', t('connectorPendingNote', { name: connector.name })));
      if (waiting) {
        nodes.push(make('p', 'cs-pending-note', t('connectorWaitlistNote', { name: connector.name })));
        if (!state.asked.has(connector.id)) nodes.push(waitlistForm(connector));
      }
      if (connected) {
        const manage = make('button', 'cs-link cs-feature-manage', t('connectorManage'));
        manage.type = 'button';
        manage.addEventListener('click', onShowMine);
        nodes.push(manage);
      }
      inner.replaceChildren(...nodes);
    };
    const setOpen = (open) => {
      element.classList.toggle('is-open', open);
      text.setAttribute('aria-expanded', String(open));
      more.classList.toggle('is-open', open);
      more.setAttribute('aria-hidden', String(!open));
      more.toggleAttribute('inert', !open);
    };
    if (state.expanded.has(connector.id)) fill();
    setOpen(state.expanded.has(connector.id));
    // The words open and close where they are (the page is not drawn again, so they move).
    const toggle = () => {
      const open = !state.expanded.has(connector.id);
      if (open) {
        state.expanded.add(connector.id);
        fill();
      } else state.expanded.delete(connector.id);
      setOpen(open);
    };
    text.addEventListener('click', toggle);
    // "Join the waitlist" at the right opens the words where the address is asked (nothing is sent before the person gives it).
    const openWaitlistForm = () => {
      if (state.asked.has(connector.id) || state.asking.has(connector.id)) return;
      if (!state.expanded.has(connector.id)) toggle();
      element.querySelector('.cs-waitlist-input')?.focus();
    };
    // The right side: a connection that needs a login logs in again, one that is not connected begins (the status of a good one only opens the words).
    action.addEventListener('click', () => {
      if (waiting) openWaitlistForm();
      else if (pending || (connected && connection.status === 'connected')) toggle();
      else if (connected) openSheet(connector, { mode: connection.mode });
      else if (!getAccountReady()) showNotification(t('connectorNeedAccount'), 'error');
      else openSheet(connector);
    });
    element.append(main, more);
    return element;
  };

  const matches = (connector, query) => {
    const needle = query.trim().toLowerCase();
    return !needle || `${connector.name} ${connector.id} ${connectorDescription(words(), connector)}`.toLowerCase().includes(needle);
  };

  /** The nodes of the list for the tab and the search of the view: `view` is { tab, query }; `showMine()` turns the page to the tab Mine. */
  const draw = (view, { showMine = () => {} } = {}) => {
    if (state.status === 'idle') void load();
    if (!words()) void loadConnectorWords(getLanguage()).then((table) => { if (table) redraw(); });
    // Without an account the page's note says so (connectors need one), and there is nothing to list.
    if (!getAccountReady()) return [];
    if (state.status === 'loading' || state.status === 'idle' || (state.status === 'ready' && !words())) return [make('div', 'cs-empty glint-words', t('connectorLoading'))];
    if (state.status === 'failed') {
      const box = make('div', 'cs-empty');
      box.append(make('p', '', t('connectorLoadFailed')));
      const retry = make('button', 'cs-button', t('connectorRetry'));
      retry.type = 'button';
      retry.addEventListener('click', () => { state.status = 'idle'; redraw(); });
      box.append(retry);
      return [box];
    }
    const found = CONNECTORS.filter((connector) => matches(connector, view.query));
    if (view.tab === 'mine') {
      const mine = found.filter((connector) => connectionOf(connector.id).status !== 'none');
      return mine.length ? mine.map((connector) => card(connector)) : [make('div', 'cs-empty', view.query ? t('connectorNoResults') : t('connectorNoneMine'))];
    }
    const rowsOf = (list) => list.map((connector) => row(connector, { onShowMine: showMine }));
    const section = (title, rows) => {
      const box = make('section', 'cs-section');
      box.append(make('h2', 'cs-section-title', title), ...rows);
      return box;
    };
    const inCategory = (category) => found.filter((connector) => connector.category === category);
    // A search looks through all of them, group by group, whatever group was open.
    if (view.query.trim()) {
      const nodes = CONNECTOR_CATEGORIES.filter((category) => inCategory(category).length).map((category) => section(t(`connectorCategory_${category}`), rowsOf(inCategory(category))));
      return nodes.length ? nodes : [make('div', 'cs-empty', t('connectorNoResults'))];
    }
    if (CONNECTOR_CATEGORIES.includes(view.category)) {
      const back = make('button', 'cs-category-back');
      back.type = 'button';
      back.innerHTML = CHEVRON;
      back.append(make('span', '', t('connectorAllCategories')));
      back.addEventListener('click', () => {
        const scroller = back.closest('.cs-body');
        view.category = '';
        redraw();
        if (scroller) scroller.scrollTop = state.frontScroll;
      });
      return [back, section(t(`connectorCategory_${view.category}`), rowsOf(inCategory(view.category)))];
    }
    const featured = FEATURED.map((id) => getConnector(id)).filter(Boolean);
    const groups = CONNECTOR_CATEGORIES.filter((category) => inCategory(category).length).map((category) => categoryRow(category, inCategory(category), view));
    return [section(t('connectorFeatured'), rowsOf(featured)), section(t('connectorCategories'), groups)];
  };

  /** One group on the front page: three of its marks, its name, who is in it and how many. */
  const categoryRow = (category, members, view) => {
    const element = make('button', 'cs-row cs-category');
    element.type = 'button';
    element.dataset.category = category;
    const marks = make('span', 'cs-category-marks');
    marks.setAttribute('aria-hidden', 'true');
    for (const connector of members.slice(0, 3)) marks.append(connectorMark(document, connector, { size: 24, className: 'cs-category-mark' }));
    const text = make('span', 'cs-text');
    const name = make('span', 'cs-name');
    name.append(make('span', 'cs-name-text', t(`connectorCategory_${category}`)));
    text.append(name, make('span', 'cs-category-who', members.slice(0, 3).map((connector) => connector.name).join(t('connectorListJoin'))));
    const count = make('span', 'cs-connect', String(members.length));
    const chevron = make('span', 'cs-connect-arrow');
    chevron.innerHTML = CHEVRON;
    count.append(chevron);
    const main = make('span', 'cs-row-main');
    main.append(marks, text, count);
    element.append(main);
    // A group opens at the top of the page (the search and the tabs stay in sight); going back returns to where the person was on the front page.
    element.addEventListener('click', () => {
      const scroller = element.closest('.cs-body');
      state.frontScroll = scroller?.scrollTop || 0;
      view.category = category;
      redraw();
      if (scroller) scroller.scrollTop = 0;
    });
    return element;
  };

  /**
   * The permissions of every connection, for the Permissions tab of the settings: one folded section for each connection (its tools in two groups, the access).
   * The connections are read when they are first needed and the tab is drawn again by `redraw` when they have come.
   */
  const permissionNodes = () => {
    if (!getAccountReady()) return getAccountKnown() ? [make('p', 'pm-empty', t('connectorNeedAccount'))] : [];
    if (state.status === 'idle') void load();
    if (state.status === 'loading' || state.status === 'idle') return [make('p', 'pm-empty glint-words', t('connectorLoading'))];
    if (state.status === 'failed') {
      const box = make('div', 'pm-empty');
      box.append(make('p', '', t('connectorLoadFailed')));
      const retry = make('button', 'cs-button', t('connectorRetry'));
      retry.type = 'button';
      retry.addEventListener('click', () => { state.status = 'idle'; redraw(); });
      box.append(retry);
      return [box];
    }
    const mine = CONNECTORS.filter((connector) => connectionOf(connector.id).status !== 'none');
    if (!mine.length) return [make('p', 'pm-empty', t('connectorNoneMine'))];
    return mine.map((connector) => {
      const connection = connectionOf(connector.id);
      const needs = connection.status === 'needs_login';
      const open = state.openPerms.has(connector.id);
      const status = make('span', `cs-conn-status${needs ? ' is-warning' : ''}`, t(needs ? 'connectorNeedsLogin' : 'connectorConnected'));
      const box = foldable({ title: connector.name, open, status, icon: connectorMark(document, connector, { size: 22, className: 'cs-fold-mark' }), onToggle: () => { if (state.openPerms.has(connector.id)) state.openPerms.delete(connector.id); else state.openPerms.add(connector.id); redraw(); }, body: () => permissionBody(connector, connection) });
      box.classList.add('cs-conn-card', 'cs-perm');
      box.dataset.connectorId = connector.id;
      return box;
    });
  };

  return { draw, permissionNodes, load, handleReturn, closeSheet, state };
}
