const assert = require('node:assert/strict');
const createTestApp = require('./helper');

describe('@kne/fastify-shorten', () => {
  describe('插件注册', () => {
    it('默认挂载 shorten 命名空间且不注册 HTTP', async () => {
      const { app, services, close } = await createTestApp();
      try {
        assert.ok(app.hasDecorator('shorten'));
        assert.equal(typeof services.sign, 'function');
        assert.equal(typeof services.decode, 'function');
        assert.equal(typeof services.remove, 'function');
        assert.equal(typeof services.getShorten, 'function');
        assert.ok(app.shorten.authenticate?.code);

        const res = await app.inject({ method: 'GET', url: '/s/ABCDEF' });
        assert.equal(res.statusCode, 404);
      } finally {
        await close();
      }
    });

    it('支持自定义 name / headerName / length / dbTableNamePrefix', async () => {
      const { app, services, close } = await createTestApp({
        name: 'inviteCode',
        headerName: 'x-invite-code',
        length: 8,
        dbTableNamePrefix: 't_invite_'
      });
      try {
        assert.equal(app.hasDecorator('shorten'), false);
        assert.ok(app.hasDecorator('inviteCode'));
        const code = await services.sign('payload');
        assert.equal(code.length, 8);
        assert.equal(await services.decode(code), 'payload');
      } finally {
        await close();
      }
    });
  });

  describe('services.sign / decode', () => {
    it('签发后可解码，短码为大写', async () => {
      const { services, close } = await createTestApp();
      try {
        const code = await services.sign('hello');
        assert.match(code, /^[0-9A-F]+$/);
        assert.equal(await services.decode(code), 'hello');
        assert.equal(await services.decode(code.toLowerCase()), 'hello');
      } finally {
        await close();
      }
    });

    it('相同 target+expires 返回同一短码', async () => {
      const { services, close } = await createTestApp();
      try {
        const expires = Date.now() + 60_000;
        const a = await services.sign('same-target', expires);
        const b = await services.sign('same-target', expires);
        assert.equal(a, b);
      } finally {
        await close();
      }
    });

    it('历史短码已过期时销毁并重新签发（同 target+expires）', async () => {
      const { services, close } = await createTestApp();
      try {
        const expiredAt = Date.now() - 1000;
        const oldCode = await services.sign('rotate-me', expiredAt);
        // 同一 hash：命中过期分支 destroy 后再生成
        const fresh = await services.sign('rotate-me', expiredAt);
        assert.notEqual(fresh, oldCode);
        await assert.rejects(() => services.decode(oldCode), /shorten expired|shorten error/);
        // 新码本身也已过期，decode 仍应失败；但签发链路已走过 destroy
        await assert.rejects(() => services.decode(fresh), /shorten expired/);
      } finally {
        await close();
      }
    });

    it('短码空间耗尽时抛 Failed to generate unique short code', async () => {
      const { services, close } = await createTestApp({
        length: 1,
        maxAttempts: 40
      });
      try {
        // length=1 时短码为 1 位 hex，共 16 种
        for (let i = 0; i < 16; i++) {
          await services.sign(`fill-${i}`);
        }
        await assert.rejects(() => services.sign(`overflow-${Date.now()}`), /Failed to generate unique short code/);
      } finally {
        await close();
      }
    });

    it('decode 不存在的短码抛 shorten error', async () => {
      const { services, close } = await createTestApp();
      try {
        await assert.rejects(() => services.decode('NOTEXIST'), /shorten error/);
      } finally {
        await close();
      }
    });

    it('decode 已过期短码抛 shorten expired', async () => {
      const { services, close } = await createTestApp();
      try {
        const code = await services.sign('temp', Date.now() + 50);
        await new Promise(r => setTimeout(r, 80));
        await assert.rejects(() => services.decode(code), /shorten expired/);
      } finally {
        await close();
      }
    });

    it('getShorten 返回记录；不存在则抛错', async () => {
      const { services, close } = await createTestApp();
      try {
        const code = await services.sign('meta');
        const row = await services.getShorten(code);
        assert.equal(row.target, 'meta');
        assert.equal(row.shorten, code);
        await assert.rejects(() => services.getShorten('MISSING1'), /shorten error/);
      } finally {
        await close();
      }
    });
  });

  describe('services.remove', () => {
    it('删除后不可再 decode；删除不存在的短码不抛错', async () => {
      const { services, close } = await createTestApp();
      try {
        const code = await services.sign('to-remove');
        await services.remove(code);
        await assert.rejects(() => services.decode(code), /shorten error/);
        await services.remove('ALREADYGONE');
      } finally {
        await close();
      }
    });
  });

  describe('authenticate.code', () => {
    it('缺 header / 非法短码 Unauthorized；合法 JSON 目标注入 payload', async () => {
      const { app, services, authenticate, close } = await createTestApp({
        headerName: 'x-user-code'
      });
      try {
        const missing = { headers: {} };
        await assert.rejects(() => authenticate.code(missing), /x-user-code is required/);

        const bad = { headers: { 'x-user-code': 'BADCODE' } };
        await assert.rejects(() => authenticate.code(bad), /x-user-code is invalid/);

        const payload = { userId: 'u1', role: 'admin' };
        const code = await services.sign(JSON.stringify(payload), Date.now() + 60_000);
        const request = { headers: { 'x-user-code': code } };
        await authenticate.code(request);
        assert.equal(request.shortenCode, code);
        assert.deepEqual(request.authenticatePayload, payload);
      } finally {
        await close();
      }
    });
  });

  describe('enableHttp', () => {
    it('enableHttp:false 不注册重定向路由', async () => {
      const { app, services, close } = await createTestApp({
        enableHttp: false,
        prefix: '/s'
      });
      try {
        const code = await services.sign('https://example.com/off');
        const res = await app.inject({ method: 'GET', url: `/s/${code}` });
        assert.equal(res.statusCode, 404);
      } finally {
        await close();
      }
    });

    it('enableHttp:true 对 http(s) 目标 302 重定向', async () => {
      const { app, services, close } = await createTestApp({
        enableHttp: true,
        prefix: '/s'
      });
      try {
        const code = await services.sign('https://example.com/path');
        const res = await app.inject({ method: 'GET', url: `/s/${code}` });
        assert.ok([301, 302].includes(res.statusCode));
        assert.match(String(res.headers.location || ''), /example\.com\/path/);
      } finally {
        await close();
      }
    });

    it('enableHttp:true 对非 URL 目标返回 JSON target', async () => {
      const { app, services, close } = await createTestApp({
        enableHttp: true,
        prefix: '/link'
      });
      try {
        const code = await services.sign('plain-text-target');
        const res = await app.inject({ method: 'GET', url: `/link/${code}` });
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.json(), { target: 'plain-text-target' });
      } finally {
        await close();
      }
    });

    it('enableHttp:true 无效短码返回错误', async () => {
      const { app, close } = await createTestApp({
        enableHttp: true,
        prefix: '/s'
      });
      try {
        const res = await app.inject({ method: 'GET', url: '/s/ZZZZZZ' });
        assert.ok(res.statusCode >= 400);
      } finally {
        await close();
      }
    });
  });
});
