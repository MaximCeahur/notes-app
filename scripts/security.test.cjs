const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createLocalApp } = require('./local-app.cjs');
const bcrypt = require('../backend/node_modules/bcryptjs');
const jwt = require('../backend/node_modules/jsonwebtoken');
let ctx, token;
const evidence = { engine: 'PGlite (PostgreSQL WASM), NestJS HTTP', observations: [] };
async function request(path, { body, method = 'GET', auth = token } = {}) {
  const res = await fetch(ctx.url + '/api' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + auth } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
before(async () => {
  ctx = await createLocalApp();
  const login = await request('/auth/login', { method: 'POST', body: { username: 'alice', password: 'alice123' } });
  assert.equal(login.status, 201);
  token = login.data.token;
});
after(async () => {
  if (ctx) { await ctx.app.close(); await ctx.db.close(); }
  writeFileSync(join(__dirname, '../docs/api-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
});
test('baseline: reproduce login bypass, private-note leak and raw SQL error in original SQL', async () => {
  const username = "alice' --";
  const beforeLogin = await ctx.db.query(`SELECT id, username FROM users WHERE username = '${username}' AND password = 'wrong'`);
  assert.equal(beforeLogin.rows[0].username, 'alice');
  const payload = "' OR TRUE --";
  const beforeSearch = await ctx.db.query(`SELECT id, user_id FROM notes WHERE user_id = 1 AND title ILIKE '%${payload}%' ORDER BY id DESC`);
  assert.ok(beforeSearch.rows.some(n => n.user_id === 2));
  let error;
  try { await ctx.db.query("SELECT id FROM notes WHERE user_id = 1 AND title ILIKE '%'%'"); } catch (err) { error = err.message; }
  assert.ok(error);
  evidence.observations.push({ check: 'Original SQL, isolated database', loginBypassed: true, searchLeaksOtherOwner: true, rawDatabaseError: error });
});
test('login rejects SQL injection; normal login still works', async () => {
  for (const username of ["alice' --", "' OR '1'='1' --"]) {
    const result = await request('/auth/login', { method: 'POST', body: { username, password: 'wrong' } });
    assert.equal(result.status, 401);
    assert.equal(result.data.token, undefined);
  }
  evidence.observations.push({ check: 'Fixed login: injection rejected', status: 401 });
});
test('search uses only title and only current owner; SQL text and quote stay data', async () => {
  assert.equal((await request('/notes?search=Examen')).data.length, 0);
  assert.equal((await request('/notes?search=Lapte')).data.length, 0);
  assert.equal((await request('/notes?search=Bun')).data.length, 1);
  for (const payload of ["' OR TRUE --", "'", "'; DROP TABLE notes; --"]) {
    const r = await request('/notes?search=' + encodeURIComponent(payload));
    assert.equal(r.status, 200); assert.deepEqual(r.data, []);
  }
  assert.equal((await request('/notes')).data.length, 2);
  evidence.observations.push({ check: 'Fixed search: SQL payload treated as text', status: 200, rows: [] });
});
test('search length and type validation: 30 accepted, 31 and arrays rejected', async () => {
  assert.equal((await request('/notes?search=' + 'a'.repeat(30))).status, 200);
  assert.equal((await request('/notes?search=' + encodeURIComponent('😀'.repeat(30)))).status, 200);
  const tooLong = await request('/notes?search=' + 'a'.repeat(31));
  assert.equal(tooLong.status, 400);
  assert.equal((await request('/notes?search=a&search=b')).status, 400);
  evidence.observations.push({ check: 'Fixed search: 31 characters', ...tooLong });
});
test('private notes cannot be read or deleted by another user', async () => {
  assert.equal((await request('/notes/3')).status, 404);
  assert.equal((await request('/notes/3', { method: 'DELETE' })).status, 404);
  assert.equal((await request('/notes/4')).status, 404);
  assert.ok((await request('/notes/public')).data.some(note => note.id === 4));
  assert.equal((await request('/notes/not-a-number')).status, 400);
  const own = await request('/notes', { method: 'POST', body: { title: 'Own', content: 'test' } });
  assert.equal(own.status, 201);
  assert.equal((await request('/notes/' + own.data.id, { method: 'DELETE' })).status, 200);
});
test('validate JSON types and require authentication', async () => {
  assert.equal((await request('/notes', { auth: '' })).status, 401);
  for (const body of [{ title: [], content: 'x' }, { title: 'x', content: {} }, { title: 'x', content: 'x', isPublic: 'false' }]) {
    assert.equal((await request('/notes', { method: 'POST', body })).status, 400);
  }
  assert.equal((await request('/auth/register', { method: 'POST', body: { username: {}, password: [] } })).status, 400);
});
test('database failures return a generic 500 without SQL or connection details', async () => {
  const query = ctx.adapter.query;
  ctx.adapter.query = async () => { throw new Error('SELECT secret FROM users; postgres://private:password@db'); };
  try {
    const result = await request('/notes');
    assert.equal(result.status, 500);
    assert.equal(JSON.stringify(result.data).includes('SELECT'), false);
    assert.equal(JSON.stringify(result.data).includes('password'), false);
    evidence.observations.push({ check: 'Fixed database error', ...result });
  } finally { ctx.adapter.query = query; }
});

test('Lab 3: validates passwords, hashes them, and issues 15-minute tokens', async () => {
  const username = 'lab3-user';
  for (const password of ['123', 'abcdefgh']) {
    const result = await request('/auth/register', { method: 'POST', body: { username, password } });
    assert.equal(result.status, 400);
  }

  const password = 'lab3-pass123';
  const registration = await request('/auth/register', { method: 'POST', body: { username, password } });
  assert.equal(registration.status, 201);
  const { rows } = await ctx.db.query('SELECT password FROM users WHERE username = $1', [username]);
  assert.match(rows[0].password, /^\$2[ab]\$10\$/);
  assert.ok(await bcrypt.compare(password, rows[0].password));

  const payload = jwt.decode(token);
  assert.equal(payload.exp - payload.iat, 900);
  assert.equal((await request('/notes/1')).status, 200);
  const expired = jwt.sign({ sub: payload.sub }, process.env.JWT_SECRET, { expiresIn: -1 });
  const withoutExpiry = jwt.sign({ sub: payload.sub }, process.env.JWT_SECRET);
  for (const invalidToken of [expired, withoutExpiry]) {
    assert.equal((await request('/notes', { auth: invalidToken })).status, 401);
  }
});

test('Lab 3: the fourth login request within a minute returns 429', async () => {
  const isolated = await createLocalApp();
  try {
    for (const expectedStatus of [401, 401, 401, 429]) {
      const result = await fetch(isolated.url + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'alice', password: 'wrong' }),
      });
      assert.equal(result.status, expectedStatus);
    }
  } finally {
    await isolated.app.close();
    await isolated.db.close();
  }
});
