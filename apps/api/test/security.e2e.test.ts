import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import type Redis from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { API_CONFIG } from '../src/commons/commons.constants';
import { configureHttp } from '../src/commons/security/http-hardening';
import { REDIS_CLIENT } from '../src/commons/security/security.constants';

const SECURITY_ENV = {
  RATE_LIMIT_MAX: '3',
  IP_BAN_STRIKES: '2',
  BLOCKED_IPS: '203.0.113.9',
  TRUST_PROXY: 'loopback',
};

describe('API security', () => {
  let app: NestExpressApplication;
  const previousEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const [name, value] of Object.entries(SECURITY_ENV)) {
      previousEnv[name] = process.env[name];
      process.env[name] = value;
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false, bodyParser: false });
    configureHttp(app, app.get(API_CONFIG), helmet);
    await app.init();
  });

  beforeEach(async () => {
    await app.get<Redis>(REDIS_CLIENT).flushdb();
  });

  afterAll(async () => {
    await app.close();
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const from = (ip: string) => request(app.getHttpServer()).get('/documents').set('X-Forwarded-For', ip);

  it('sends security headers and hides the framework', async () => {
    const response = await from('198.51.100.1').expect(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('rate limits per client IP, then bans an IP that keeps going', async () => {
    for (let index = 0; index < 3; index += 1) await from('198.51.100.2').expect(200);
    expect((await from('198.51.100.2').expect(429)).body.code).toBe('RATE_LIMITED');
    expect((await from('198.51.100.2').expect(429)).body.code).toBe('RATE_LIMITED');
    expect((await from('198.51.100.2').expect(403)).body.code).toBe('IP_BLOCKED');

    await from('198.51.100.3').expect(200);
  });

  it('rejects denylisted addresses outright', async () => {
    expect((await from('203.0.113.9').expect(403)).body.code).toBe('IP_BLOCKED');
  });

  it('rejects malformed ids and oversized JSON bodies', async () => {
    expect((await request(app.getHttpServer()).get('/documents/bad$id').expect(400)).body.code).toBe('ID_INVALID');
    await request(app.getHttpServer())
      .post('/values/abc/review')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ action: 'approve', note: 'x'.repeat(60_000) }))
      .expect(413)
      .expect((response) => expect(response.body.code).toBe('PAYLOAD_TOO_LARGE'));
  });
});
