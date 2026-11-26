import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import type Redis from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { API_CONFIG } from '../src/commons/commons.constants';
import type { ApiConfig } from '../src/commons/config';
import { configureHttp } from '../src/commons/security/http-hardening';
import { REDIS_CLIENT } from '../src/commons/security/security.constants';

const SECURITY_ENV = {
  RATE_LIMIT_MAX: '3',
  IP_BAN_STRIKES: '2',
  BLOCKED_IPS: '203.0.113.9',
  TRUST_PROXY: 'loopback',
  CORS_ORIGIN: 'https://ui.example.test',
  SERVE_UI_DIR: join(__dirname, 'fixtures/ui'),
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

  it('allows cross-origin calls only from the configured UI origin and keeps health unthrottled', async () => {
    const allowed = await from('198.51.100.4').set('Origin', 'https://ui.example.test').expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://ui.example.test');
    const other = await from('198.51.100.5').set('Origin', 'https://evil.example.test').expect(200);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
    for (let index = 0; index < 6; index += 1) {
      await request(app.getHttpServer()).get('/health').set('X-Forwarded-For', '198.51.100.6').expect(200, { status: 'ok' });
    }
  });

  it('ignores spoofed leading X-Forwarded-For entries', async () => {
    await request(app.getHttpServer()).get('/documents').set('X-Forwarded-For', '203.0.113.9, 198.51.100.8').expect(200);
  });

  it('serves the bundled UI from the API origin when configured', async () => {
    const page = await request(app.getHttpServer()).get('/').expect(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.text).toContain('<div id="root">');
    expect(page.headers['cache-control']).toBe('no-cache');
  });

  it('uses the configured client-IP header when the edge provides one', async () => {
    const config = app.get<ApiConfig>(API_CONFIG);
    config.security.clientIpHeader = 'cf-connecting-ip';
    try {
      const fromEdge = (ip: string) => request(app.getHttpServer()).get('/documents')
        .set('CF-Connecting-IP', ip).set('X-Forwarded-For', `10.9.9.${Math.floor(Math.random() * 200)}`);
      for (let index = 0; index < 3; index += 1) await fromEdge('198.51.100.20').expect(200);
      expect((await fromEdge('198.51.100.20').expect(429)).body.code).toBe('RATE_LIMITED');
      await fromEdge('198.51.100.21').expect(200);
      for (let index = 0; index < 4; index += 1) await fromEdge('not-an-ip, 198.51.100.22').expect(200);
    } finally {
      config.security.clientIpHeader = undefined;
    }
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
