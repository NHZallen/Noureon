import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { createDatabase } from '../helpers/database/supabase-database.js';

// The table of the computers connected with the browser extension (supabase/migrations/20270102100000_computers.sql, 20270102120000_computers_login.sql), with the real SQL.

let database;
before(async () => { database = await createDatabase(); }, { timeout: 120_000 });
after(() => database?.close());

test('only the server reaches the computers of a person, and they go with the account', async () => {
  const ann = await database.createUser('ann@example.test');
  await database.db.query('insert into public.computers (user_id, device, name) values ($1, gen_random_uuid(), $2)', [ann, 'Chrome · Windows']);
  const as = database.asUser(ann);
  assert.match((await as.error('select * from public.computers'))?.message || 'it worked', /permission denied/);
  assert.match((await as.error("insert into public.computers (user_id, device) values (auth.uid(), gen_random_uuid())"))?.message || 'it worked', /permission denied/);
  assert.match((await database.anon.error('select * from public.computers'))?.message || 'it worked', /permission denied/);
  await database.db.query('delete from auth.users where id = $1', [ann]);
  assert.equal((await database.db.query('select count(*)::int as n from public.computers')).rows[0].n, 0);
});
