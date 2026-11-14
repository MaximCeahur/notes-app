// Read-only checks of the running Docker app; never prints tokens or note text.
const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
async function main() {
  const base = 'http://127.0.0.1:8081';
  const observations = [];
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes('/assets/'));
  observations.push({ check: 'Built React page through Nginx', status: 200 });
  const health = await fetch(base + '/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'ok');
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'alice', password: 'alice123' }),
  });
  assert.equal(login.status, 201);
  const { token } = await login.json();
  assert.ok(token);
  observations.push({ check: 'Normal login through Nginx and PostgreSQL 17', status: 201 });
  const bypass = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: "alice' --", password: 'wrong' }),
  });
  assert.equal(bypass.status, 401);
  observations.push({ check: 'SQL injection login rejected', status: 401 });
  for (const [search, status] of [["' OR TRUE --", 200], ['a'.repeat(30), 200], ['a'.repeat(31), 400]]) {
    const response = await fetch(base + '/api/notes?search=' + encodeURIComponent(search), {
      headers: { Authorization: 'Bearer ' + token },
    });
    assert.equal(response.status, status);
    if (search === "' OR TRUE --") assert.deepEqual(await response.json(), []);
    observations.push({ check: 'Search: ' + search, status });
  }
  const result = { environment: 'Ubuntu 24.04 / WSL2, Docker Compose, PostgreSQL 17, NestJS, Nginx', observations };
  writeFileSync(join(__dirname, '../docs/docker-evidence.json'), JSON.stringify(result, null, 2) + '\n');
  console.log('Docker HTTP checks passed: page, health, login, SQL injection rejection, 30/31 limit.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
