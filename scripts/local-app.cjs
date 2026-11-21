// Local integration harness: real controllers, PostgreSQL compiled to WASM.
// Production Docker uses pg and PostgreSQL 17 through DbService instead.
const { randomBytes } = require('node:crypto');
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
require('../backend/node_modules/reflect-metadata');

const { NestFactory } = require('../backend/node_modules/@nestjs/core');
const { PGlite } = require('../backend/node_modules/@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DbService } = require('../backend/dist/db.service');
const { AppModule } = require('../backend/dist/app.module');

async function createLocalApp({ persistent = false } = {}) {
  const db = new PGlite(persistent ? join(__dirname, '../.local-data') : undefined);
  const exists = await db.query("SELECT to_regclass('public.users') AS users");
  if (!exists.rows[0].users) await db.exec(readFileSync(join(__dirname, '../db/init.sql'), 'utf8'));
  const app = await NestFactory.create(AppModule, { logger: false });
  const adapter = app.get(DbService);
  adapter.query = async (sql, params = []) => {
    const result = await db.query(sql, params);
    return { ...result, rowCount: result.affectedRows ?? result.rows.length };
  };
  app.setGlobalPrefix('api');
  try {
    await app.listen(persistent ? 3081 : 0, '127.0.0.1');
  } catch (error) {
    await app.close();
    await db.close();
    throw error;
  }
  return { app, db, adapter, url: await app.getUrl() };
}

module.exports = { createLocalApp };
if (require.main === module) {
  createLocalApp({ persistent: true }).then(({ app, db, url }) => {
    console.log(`Local PGlite API: ${url}/api (alice / alice123)`);
    const stop = async () => { await app.close(); await db.close(); process.exit(0); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }).catch(error => { console.error(error); process.exitCode = 1; });
}
