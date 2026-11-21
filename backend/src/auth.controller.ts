import { BadRequestException, Body, Controller, OnModuleInit, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { createToken } from './auth';
import { DbService } from './db.service';

const BCRYPT_COST = 10;
const BCRYPT_HASH_PATTERN = '^[$]2[aby][$][0-9]{2}[$][./A-Za-z0-9]{53}$';

function bcryptInput(password: string) {
  if (Buffer.byteLength(password, 'utf8') <= 72) return password;
  // Prehash long passwords so bcrypt can distinguish bytes beyond its 72-byte limit.
  return createHash('sha384').update(password).digest('base64');
}

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController implements OnModuleInit {
  constructor(private db: DbService) {}

  async onModuleInit() {
    const result = await this.db.query(
      'SELECT id, password FROM users WHERE password !~ $1',
      [BCRYPT_HASH_PATTERN],
    );
    for (const { id, password } of result.rows) {
      const hash = await bcrypt.hash(bcryptInput(password), BCRYPT_COST);
      await this.db.query(
        'UPDATE users SET password = $1 WHERE id = $2 AND password = $3',
        [hash, id, password],
      );
    }
  }

  @Post('register')
  async register(@Body() body: { username: string; password: string }) {
    if (!body || typeof body.username !== 'string' || !body.username.trim() || typeof body.password !== 'string' || !body.password) {
      throw new BadRequestException('Completează utilizatorul și parola');
    }
    if ([...body.password].length < 8) {
      throw new BadRequestException('Parola trebuie să aibă cel puțin 8 caractere');
    }
    if (!/[0-9]/.test(body.password)) {
      throw new BadRequestException('Parola trebuie să conțină cel puțin o cifră');
    }
    const hash = await bcrypt.hash(bcryptInput(body.password), BCRYPT_COST);
    try {
      const result = await this.db.query(
        'INSERT INTO users (username, password) VALUES ($1, $2) RETURNING id, username',
        [body.username, hash],
      );
      const user = result.rows[0];
      return { token: createToken(user), username: user.username };
    } catch {
      throw new BadRequestException('Utilizatorul există deja');
    }
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('login')
  async login(@Body() body: { username: string; password: string }) {
    if (!body || typeof body.username !== 'string' || !body.username.trim() || typeof body.password !== 'string' || !body.password) {
      throw new BadRequestException('Completeaza utilizatorul si parola');
    }
    const result = await this.db.query(
      'SELECT id, username, password FROM users WHERE username = $1',
      [body.username],
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(bcryptInput(body.password), user.password))) {
      throw new UnauthorizedException('Utilizator sau parolă greșită');
    }
    return { token: createToken(user), username: user.username };
  }
}
