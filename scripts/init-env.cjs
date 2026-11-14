const { randomBytes } = require('node:crypto');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
try {
  writeFileSync(join(__dirname, '../.env'), [
    'DB_NAME=notes', 'DB_USER=notes',
    'DB_PASSWORD=' + randomBytes(24).toString('hex'),
    'JWT_SECRET=' + randomBytes(32).toString('hex'), '',
  ].join('\n'), { flag: 'wx' });
  console.log('.env created with random secrets. Do not publish it.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists; kept existing values.');
}
