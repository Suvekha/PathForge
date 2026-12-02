const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

process.env.JWT_SECRET = 'test-secret-key';
process.env.JWT_EXPIRES_IN = '1h';

const oracleModulePath   = path.resolve(__dirname, '../src/db/oracle.js');
const rateLimiterPath    = path.resolve(__dirname, '../src/utils/rateLimiter.js');
const authMiddlewarePath = path.resolve(__dirname, '../src/middleware/auth.js');
const authRoutePath      = path.resolve(__dirname, '../src/routes/auth.js');

const withServer = async (mounts, fn) => {
  const app = express();
  app.use(express.json());
  for (const [mountPath, router] of mounts) {
    app.use(mountPath, router);
  }
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const requestJson = async (url, { method = 'GET', token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
};

const loadRateLimiter = () => {
  delete require.cache[rateLimiterPath];
  return require(rateLimiterPath);
};

const loadAuthMiddleware = () => {
  delete require.cache[authMiddlewarePath];
  return require(authMiddlewarePath);
};

const loadAuthRouter = (mockOracle) => {
  delete require.cache[authRoutePath];
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracle,
  };
  return require(authRoutePath);
};

// ── Helper: simple auth-protected test router ──────────────────
const makeProtectedRouter = (authMw) => {
  const router = express.Router();
  router.use(authMw);
  router.get('/protected', (req, res) => {
    res.json({ success: true, userId: req.user.userId });
  });
  return router;
};

// ── 1. JWT error standardization ──────────────────────────────
test('auth: missing token returns 401', async () => {
  const authMw = loadAuthMiddleware();
  await withServer([['/api', makeProtectedRouter(authMw)]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/protected`);
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });
});

test('auth: expired token returns 401', async () => {
  const authMw = loadAuthMiddleware();
  const expiredToken = jwt.sign({ userId: 1 }, process.env.JWT_SECRET, { expiresIn: '-1h' });

  await withServer([['/api', makeProtectedRouter(authMw)]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/protected`, { token: expiredToken });
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });
});

test('auth: malformed token returns 401', async () => {
  const authMw = loadAuthMiddleware();

  await withServer([['/api', makeProtectedRouter(authMw)]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/protected`, { token: 'not.a.jwt' });
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });
});

test('auth: invalid signature token returns 401', async () => {
  const authMw = loadAuthMiddleware();
  const badToken = jwt.sign({ userId: 1 }, 'wrong-secret');

  await withServer([['/api', makeProtectedRouter(authMw)]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/protected`, { token: badToken });
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });
});

test('auth: valid token authenticates successfully', async () => {
  const authMw = loadAuthMiddleware();
  const token = jwt.sign({ userId: 42 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  await withServer([['/api', makeProtectedRouter(authMw)]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/protected`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.userId, 42);
  });
});

// ── 2. Rate limiting ──────────────────────────────────────────
test('rate limiter: login route returns 429 after exceeding limit', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: {
            userId: 1,
            fullName: 'Test User',
            hash,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) {
        return {};
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      const res = await requestJson(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'test@example.com', password: 'Secret123' },
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
  });
});

test('rate limiter: register route returns 429 after exceeding limit', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.register_user')) {
        return {
          outBinds: {
            userId: 1,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      const res = await requestJson(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        body: { fullName: 'Test User', email: `user${i}@example.com`, password: 'Secret123' },
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
  });
});

test('rate limiter: profile route is not rate limited', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.get_user_profile')) {
        return {
          outBinds: {
            cur: {
              getRows: async () => [{ USER_ID: 1, FULL_NAME: 'Test' }],
              close: async () => {},
            },
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });
  const token = jwt.sign({ userId: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    // Make more than 10 requests to profile — should never get 429
    let got429 = false;
    for (let i = 0; i < 15; i++) {
      const res = await requestJson(`${baseUrl}/api/auth/profile`, { token });
      if (res.status === 429) got429 = true;
    }
    assert.equal(got429, false, 'Profile route should not be rate limited');
  });
});

test('rate limiter: login and registration counters are independent', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: { userId: 1, fullName: 'Test', hash, status: 'SUCCESS', message: 'OK' },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) return {};
      if (sql.includes('PKG_AUTH.register_user')) {
        return { outBinds: { userId: 2, status: 'SUCCESS', message: 'OK' } };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    // Exhaust the login counter (11 requests → last is 429)
    let loginLast = 0;
    for (let i = 0; i < 11; i++) {
      const res = await requestJson(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'test@example.com', password: 'Secret123' },
      });
      loginLast = res.status;
    }
    assert.equal(loginLast, 429, 'login should be rate limited after 10 requests');

    // Registration should still work — independent counter
    const regRes = await requestJson(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      body: { fullName: 'New User', email: 'new@example.com', password: 'Secret123' },
    });
    assert.notEqual(regRes.status, 429, 'register should not be rate limited by login counter');
    assert.equal(regRes.status, 201);
  });
});

test('rate limiter: expired entries are cleaned up by sweepExpired', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: { userId: 1, fullName: 'Test', hash, status: 'SUCCESS', message: 'OK' },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) return {};
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    // Create an entry
    await requestJson(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { email: 'test@example.com', password: 'Secret123' },
    });
    assert.ok(rateLimiter.size() > 0, 'entry should exist after request');

    // Advance time past the window and sweep
    const originalNow = Date.now;
    Date.now = () => originalNow() + 120000; // 2 minutes in the future
    rateLimiter.sweepExpired();
    Date.now = originalNow;

    assert.equal(rateLimiter.size(), 0, 'expired entries should be removed');
  });
});

test('rate limiter: normal requests work after window resets', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: { userId: 1, fullName: 'Test', hash, status: 'SUCCESS', message: 'OK' },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) return {};
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    // Use up the limit (10 requests succeed)
    for (let i = 0; i < 10; i++) {
      const res = await requestJson(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        body: { email: 'test@example.com', password: 'Secret123' },
      });
      assert.equal(res.status, 200);
    }

    // 11th request is rate limited
    const blocked = await requestJson(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { email: 'test@example.com', password: 'Secret123' },
    });
    assert.equal(blocked.status, 429);

    // Advance time past the window — request should succeed again
    const originalNow = Date.now;
    Date.now = () => originalNow() + 120000;
    const afterReset = await requestJson(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { email: 'test@example.com', password: 'Secret123' },
    });
    Date.now = originalNow;

    assert.equal(afterReset.status, 200, 'request should succeed after window expires');
  });
});

// ── 3. JWT expiration configuration ───────────────────────────
test('auth: login token respects JWT_EXPIRES_IN configuration', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: {
            userId: 10,
            fullName: 'Arjun Sharma',
            hash,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) {
        return {};
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { email: 'arjun@example.com', password: 'Secret123' },
    });
    assert.equal(res.status, 200);
    assert.ok(res.data.token);

    const decoded = jwt.verify(res.data.token, process.env.JWT_SECRET);
    assert.equal(decoded.userId, 10);
    assert.equal(decoded.fullName, 'Arjun Sharma');
    assert.equal(decoded.email, undefined, 'email should not be in JWT payload');
    assert.ok(decoded.exp, 'token should have an expiration');
  });
});

test('auth: register token respects JWT_EXPIRES_IN configuration', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.register_user')) {
        return {
          outBinds: {
            userId: 20,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      body: { fullName: 'Priya Patel', email: 'priya@example.com', password: 'Secret123' },
    });
    assert.equal(res.status, 201);
    assert.ok(res.data.token);

    const decoded = jwt.verify(res.data.token, process.env.JWT_SECRET);
    assert.equal(decoded.userId, 20);
    assert.equal(decoded.fullName, 'Priya Patel');
    assert.equal(decoded.email, undefined, 'email should not be in JWT payload');
    assert.ok(decoded.exp, 'token should have an expiration');
  });
});

// ── 4. Existing functionality preserved ─────────────────────
test('auth: login response structure preserved', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const hash = await bcrypt.hash('Secret123', 4);
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        return {
          outBinds: {
            userId: 5,
            fullName: 'Test User',
            hash,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) {
        return {};
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      body: { email: 'test@example.com', password: 'Secret123' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.message, 'Login successful');
    assert.ok(res.data.token);
    assert.equal(res.data.user.userId, 5);
    assert.equal(res.data.user.fullName, 'Test User');
    assert.equal(res.data.user.email, 'test@example.com');
  });
});

test('auth: register response structure preserved', async () => {
  const rateLimiter = loadRateLimiter();
  rateLimiter.reset();

  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.register_user')) {
        return {
          outBinds: {
            userId: 8,
            status: 'SUCCESS',
            message: 'OK',
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const authRouter = loadAuthRouter({ getConnection: async () => mockConn });

  await withServer([['/api/auth', authRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      body: { fullName: 'New User', email: 'new@example.com', password: 'Secret123' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.equal(res.data.message, 'Account created successfully');
    assert.ok(res.data.token);
    assert.equal(res.data.user.userId, 8);
    assert.equal(res.data.user.fullName, 'New User');
    assert.equal(res.data.user.email, 'new@example.com');
  });
});