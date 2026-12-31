// A cloud client for the sync password's parts (user_workspaces, user_vault_recovery, replace_sync_vault) over the real SQL of a test database (helpers/database/supabase-database.js), as one page of one
// person has it. `life`: { online, luck() } says whether a request goes through: 'ok', 'lost' (nothing arrives) or 'unheard' (the cloud does it, the answer is lost). `onChange(row)`: told of every
// write of the settings row, as the live channel would.

const json = (value) => (value === undefined || value === null ? null : JSON.stringify(value));
const JSONB = new Set(['config', 'sensitive_config', 'vault_record', 'slots']);

export function createVaultCloudClient({ database, userId, claims = null, life = { luck: () => 'ok' }, onChange = () => {} }) {
  const db = database.asUser(userId, claims);
  const plain = (row) => row && JSON.parse(JSON.stringify(row));
  const wholeRow = async () => plain((await db.query('select to_jsonb(t) as row from public.user_workspaces t where user_id = $1', [userId]))[0]?.row) || null;
  const request = async (work) => {
    const luck = life.luck();
    if (luck === 'lost') return { data: null, error: new Error('Failed to fetch') };
    let data = null;
    let error = null;
    try { data = await work(); } catch (caught) { error = caught; }
    return luck === 'unheard' ? { data: null, error: new Error('Failed to fetch') } : { data: error ? null : data, error };
  };
  const upsert = async (table, row) => {
    const names = Object.keys(row);
    const written = await db.query(`insert into public.${table} (${names.join(', ')}) values (${names.map((name, index) => `$${index + 1}${JSONB.has(name) ? '::jsonb' : ''}`).join(', ')})
      on conflict (user_id) do update set ${names.filter((name) => name !== 'user_id').map((name) => `${name} = excluded.${name}`).join(', ')} returning to_jsonb(${table}.*) as row`, names.map((name) => (JSONB.has(name) ? json(row[name]) : row[name])));
    if (table === 'user_workspaces') onChange(plain(written[0].row));
    return written.map((entry) => plain(entry.row));
  };
  // .update(row).eq(…).eq(…) or .is(…, null), .select().maybeSingle()
  const updateOf = (table, row) => {
    const names = Object.keys(row).filter((name) => name !== 'user_id');
    const values = names.map((name) => (JSONB.has(name) ? json(row[name]) : row[name]));
    const conditions = [];
    const builder = {
      eq(name, value) { values.push(value); conditions.push(`${name} = $${values.length}`); return builder; },
      is(name) { conditions.push(`${name} is null`); return builder; },
      select: () => ({
        maybeSingle: () => request(async () => {
          const [found] = await db.query(`update public.${table} set ${names.map((name, index) => `${name} = $${index + 1}${JSONB.has(name) ? '::jsonb' : ''}`).join(', ')} where ${conditions.join(' and ')} returning to_jsonb(${table}.*) as row`, values);
          if (found && table === 'user_workspaces') onChange(plain(found.row));
          return found ? plain(found.row) : null;
        })
      })
    };
    return builder;
  };
  return {
    auth: { getSession: async () => ({ data: { session: { user: { id: userId } } }, error: null }) },
    storage: { from: () => ({}) },
    channel: (name) => ({ name, on() { return this; }, subscribe() { return this; } }),
    removeChannel: async () => {},
    from: (table) => ({
      select: () => ({ eq: () => ({ maybeSingle: () => request(async () => plain((await db.query(`select to_jsonb(t) as row from public.${table} t where user_id = $1`, [userId]))[0]?.row) || null) }) }),
      update: (row) => updateOf(table, row),
      upsert: (row) => ({
        select: () => {
          const answer = request(() => upsert(table, row));
          return { then: (...args) => answer.then(...args), single: async () => { const { data, error } = await answer; return { data: data?.[0] || null, error }; } };
        }
      }),
      delete: () => ({ eq: () => request(() => db.query(`delete from public.${table} where user_id = $1`, [userId])) })
    }),
    rpc: (name, args) => request(async () => {
      const names = Object.keys(args);
      const [{ done }] = await db.query(`select public.${name}(${names.map((key, index) => `${key} => $${index + 1}::jsonb`).join(', ')}) as done`, names.map((key) => json(args[key])));
      onChange(await wholeRow());
      return plain(done);
    })
  };
}
