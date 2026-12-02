const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const oracledb = require('oracledb');

process.env.JWT_SECRET = 'test-secret-key';
process.env.JWT_EXPIRES_IN = '1h';

const {
  parsePositiveInt,
  isValidEmail,
  validateRoadmapInput,
  sanitizeClientMessage,
} = require('../src/utils/validators');

const oracleModulePath = path.resolve(__dirname, '../src/db/oracle.js');

// Helper: start an ephemeral Express test server for a router
const withServer = async (mountPath, router, fn) => {
  const app = express();
  app.use(express.json());
  app.use(mountPath, router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}${mountPath}`;
  try {
    await fn(baseUrl);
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

// ── 1. Validator unit tests ─────────────────────────────────
test('validators: parsePositiveInt accepts positive integers and rejects invalid values', () => {
  assert.equal(parsePositiveInt('1'), 1);
  assert.equal(parsePositiveInt('42'), 42);
  assert.equal(parsePositiveInt(7), 7);
  assert.equal(parsePositiveInt('0'), null);
  assert.equal(parsePositiveInt('-5'), null);
  assert.equal(parsePositiveInt('12.5'), null);
  assert.equal(parsePositiveInt('abc'), null);
  assert.equal(parsePositiveInt('12abc'), null);
  assert.equal(parsePositiveInt(undefined), null);
});

test('validators: isValidEmail checks format and length', () => {
  assert.equal(isValidEmail('user@example.com'), true);
  assert.equal(isValidEmail('  User@Example.COM '), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail(`${'a'.repeat(145)}@b.com`), false);
});

test('validators: validateRoadmapInput enforces constraints', () => {
  const ok = validateRoadmapInput({
    interestName: '  Oracle PL/SQL ',
    skillLevel: 'Intermediate',
    targetWeeks: 12,
    depthAnswers: { goal: 'Job' },
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.value, {
    interestName: 'Oracle PL/SQL',
    skillLevel: 'intermediate',
    targetWeeks: 12,
    depthAnswers: { goal: 'Job' },
  });

  assert.equal(validateRoadmapInput({ interestName: '', skillLevel: 'beginner', targetWeeks: 4 }).valid, false);
  assert.equal(validateRoadmapInput({ interestName: 'Python', skillLevel: 'expert', targetWeeks: 4 }).valid, false);
  assert.equal(validateRoadmapInput({ interestName: 'Python', skillLevel: 'beginner', targetWeeks: 0 }).valid, false);
  assert.equal(validateRoadmapInput({ interestName: 'Python', skillLevel: 'beginner', targetWeeks: 521 }).valid, false);
  assert.equal(validateRoadmapInput({ interestName: 'Python', skillLevel: 'beginner', targetWeeks: 4.5 }).valid, false);
  assert.equal(validateRoadmapInput({ interestName: 'Python', skillLevel: 'beginner', targetWeeks: 4, depthAnswers: ['bad'] }).valid, false);
});

test('validators: sanitizeClientMessage strips Oracle/PLSQL error codes', () => {
  assert.equal(sanitizeClientMessage('Email already registered', 'Fallback'), 'Email already registered');
  assert.equal(sanitizeClientMessage('ORA-04091: table is mutating', 'Fallback'), 'Fallback');
  assert.equal(sanitizeClientMessage('PLS-00306: wrong args', 'Fallback'), 'Fallback');
  assert.equal(sanitizeClientMessage('ERROR: internal failure', 'Fallback'), 'Fallback');
});

// ── 2. oracle.js configuration & withTransaction tests ────────
test('oracle.js sets fetchAsString for CLOB and manages commit/rollback/close in withTransaction', async () => {
  const originalCreatePool = oracledb.createPool;
  const events = [];
  const fakeConn = {
    commit:   async () => { events.push('commit'); },
    rollback: async () => { events.push('rollback'); },
    close:    async () => { events.push('close'); },
  };
  oracledb.createPool = async () => ({
    getConnection: async () => fakeConn,
  });

  delete require.cache[oracleModulePath];
  const oracle = require(oracleModulePath);
  try {
    assert.deepEqual(oracledb.fetchAsString, [oracledb.CLOB]);
    await oracle.initPool();

    const out = await oracle.withTransaction(async (conn) => {
      assert.equal(conn, fakeConn);
      events.push('work');
      return 123;
    });
    assert.equal(out, 123);
    assert.deepEqual(events, ['work', 'commit', 'close']);

    events.length = 0;
    await assert.rejects(
      oracle.withTransaction(async () => {
        events.push('failing-work');
        throw new Error('ORA-00001: unique constraint');
      }),
      /ORA-00001/
    );
    assert.deepEqual(events, ['failing-work', 'rollback', 'close']);
  } finally {
    oracledb.createPool = originalCreatePool;
  }
});

// ── 3. Route tests with mocked oracle.js ────────────────────
const loadRouterWithMockOracle = (routeRelPath, mockOracle) => {
  const routePath = path.resolve(__dirname, routeRelPath);
  delete require.cache[routePath];
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracle,
  };
  return require(routePath);
};

test('auth routes: login awaits update_last_login before closing connection and sanitizes errors', async () => {
  const hash = await bcrypt.hash('Secret123', 4);
  const events = [];
  const mockConn = {
    execute: async (sql) => {
      if (sql.includes('PKG_AUTH.login_user')) {
        events.push('login_user');
        return {
          outBinds: {
            userId: 10,
            fullName: 'Arjun Sharma',
            hash,
            status: 'SUCCESS',
            message: 'User found',
          },
        };
      }
      if (sql.includes('PKG_AUTH.update_last_login')) {
        await new Promise((r) => setTimeout(r, 15));
        events.push('update_last_login');
        return {};
      }
      throw new Error('Unexpected SQL');
    },
    close: async () => {
      events.push('close');
    },
  };

  const authRouter = loadRouterWithMockOracle('../src/routes/auth.js', {
    getConnection: async () => mockConn,
  });

  await withServer('/api/auth', authRouter, async (baseUrl) => {
    const ok = await requestJson(`${baseUrl}/login`, {
      method: 'POST',
      body: { email: 'arjun@example.com', password: 'Secret123' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.success, true);
    assert.ok(ok.data.token);
    assert.deepEqual(events, ['login_user', 'update_last_login', 'close']);

    const badEmail = await requestJson(`${baseUrl}/register`, {
      method: 'POST',
      body: { fullName: 'Arjun', email: 'not-an-email', password: 'Secret123' },
    });
    assert.equal(badEmail.status, 400);
    assert.equal(badEmail.data.success, false);
  });
});

test('roadmap routes: atomic creation, CLOB parsing, validation, and advance_week NOT_FOUND', async () => {
  const token = jwt.sign({ userId: 7, email: 'u@example.com', fullName: 'Test User' }, process.env.JWT_SECRET);
  let failOnTask = false;
  const txEvents = [];
  const capturedCommits = [];

  const mockConnFactory = () => ({
    execute: async (sql, binds) => {
      if (sql.includes('PKG_ROADMAP.save_interest')) {
        capturedCommits.push(['save_interest', binds.commit]);
        return { outBinds: { intId: 55, status: 'SUCCESS', message: 'Interest saved' } };
      }
      if (sql.includes('PKG_ROADMAP.create_roadmap')) {
        capturedCommits.push(['create_roadmap', binds.commit]);
        return { outBinds: { rmId: 99, status: 'SUCCESS' } };
      }
      if (sql.includes('PKG_PROGRESS.insert_task')) {
        capturedCommits.push(['insert_task', binds.commit]);
        if (failOnTask) throw new Error('ORA-01400: cannot insert NULL');
        return { outBinds: { tid: 1001 } };
      }
      if (sql.includes('PKG_PROGRESS.insert_milestone')) {
        capturedCommits.push(['insert_milestone', binds.commit]);
        return { outBinds: { mid: 2001 } };
      }
      if (sql.includes('PKG_ROADMAP.get_roadmap')) {
        return {
          outBinds: {
            cur: {
              getRows: async () => [{
                ROADMAP_ID: 99,
                ROADMAP_JSON: JSON.stringify({ summary: 'Test', totalWeeks: 4 }),
                TOTAL_WEEKS: 4,
              }],
              close: async () => {},
            },
          },
        };
      }
      if (sql.includes('PKG_ROADMAP.advance_week')) {
        return {
          outBinds: {
            status: binds.rid === 404 ? 'NOT_FOUND' : 'ADVANCED',
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    commit:   async () => { txEvents.push('commit'); },
    rollback: async () => { txEvents.push('rollback'); },
    close:    async () => { txEvents.push('close'); },
  });

  const roadmapRouter = loadRouterWithMockOracle('../src/routes/roadmap.js', {
    getConnection: async () => mockConnFactory(),
    withTransaction: async (work) => {
      const conn = mockConnFactory();
      try {
        const res = await work(conn);
        await conn.commit();
        return res;
      } catch (e) {
        await conn.rollback();
        throw e;
      } finally {
        await conn.close();
      }
    },
  });

  await withServer('/api/roadmap', roadmapRouter, async (baseUrl) => {
    // Validation rejects bad targetWeeks
    const badWeeks = await requestJson(`${baseUrl}/interest`, {
      method: 'POST',
      token,
      body: { interestName: 'SQL', skillLevel: 'beginner', targetWeeks: 999 },
    });
    assert.equal(badWeeks.status, 400);

    // Atomic success passes p_commit = 0 and commits once
    const created = await requestJson(`${baseUrl}/interest`, {
      method: 'POST',
      token,
      body: { interestName: 'SQL', skillLevel: 'beginner', targetWeeks: 4 },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.roadmapId, 99);
    assert.ok(capturedCommits.every(([, c]) => c === 0));
    assert.deepEqual(txEvents, ['commit', 'close']);

    // Atomic rollback on insert_task failure without leaking ORA-01400
    txEvents.length = 0;
    failOnTask = true;
    const failed = await requestJson(`${baseUrl}/interest`, {
      method: 'POST',
      token,
      body: { interestName: 'SQL', skillLevel: 'beginner', targetWeeks: 4 },
    });
    assert.equal(failed.status, 500);
    assert.equal(failed.data.message, 'Failed to generate roadmap');
    assert.ok(!JSON.stringify(failed.data).includes('ORA-'));
    assert.deepEqual(txEvents, ['rollback', 'close']);

    // GET /:id validates param and parses CLOB ROADMAP_JSON into ROADMAP_DATA
    const badId = await requestJson(`${baseUrl}/abc`, { token });
    assert.equal(badId.status, 400);

    const fetched = await requestJson(`${baseUrl}/99`, { token });
    assert.equal(fetched.status, 200);
    assert.equal(typeof fetched.data.roadmap.ROADMAP_JSON, 'string');
    assert.deepEqual(fetched.data.roadmap.ROADMAP_DATA, { summary: 'Test', totalWeeks: 4 });

    // advance-week maps NOT_FOUND -> 404 and ADVANCED -> 200
    const notFound = await requestJson(`${baseUrl}/404/advance-week`, { method: 'POST', token });
    assert.equal(notFound.status, 404);

    const advanced = await requestJson(`${baseUrl}/99/advance-week`, { method: 'POST', token });
    assert.equal(advanced.status, 200);
    assert.equal(advanced.data.status, 'ADVANCED');
  });
});

test('progress routes: ownership checks, parameter validation, and error sanitization', async () => {
  const token = jwt.sign({ userId: 7, email: 'u@example.com', fullName: 'Test User' }, process.env.JWT_SECRET);

  const mockConn = {
    execute: async (sql, binds) => {
      if (sql.includes('PKG_PROGRESS.get_weekly_tasks')) {
        assert.equal(binds.uid, 7);
        const owned = binds.rid === 10;
        return {
          outBinds: {
            found: owned ? 1 : 0,
            cur: {
              getRows: async () => (owned ? [{ TASK_ID: 1, TASK_TITLE: 'Task 1' }] : []),
              close: async () => {},
            },
          },
        };
      }
      if (sql.includes('PKG_PROGRESS.get_monthly_milestones')) {
        assert.equal(binds.uid, 7);
        const owned = binds.rid === 10;
        return {
          outBinds: {
            found: owned ? 1 : 0,
            cur: {
              getRows: async () => (owned ? [{ MILESTONE_ID: 5, MILESTONE_TITLE: 'M1' }] : []),
              close: async () => {},
            },
          },
        };
      }
      if (sql.includes('PKG_PROGRESS.mark_task_complete')) {
        if (binds.tid === 999) {
          throw new Error('ORA-06502: PL/SQL numeric or value error');
        }
        return {
          outBinds: {
            status: 'ERROR',
            message: 'Task not found or does not belong to user',
            streak: 0,
            allDone: 0,
          },
        };
      }
      if (sql.includes('PKG_PROGRESS.mark_milestone_achieved')) {
        return {
          outBinds: {
            status: 'ALREADY_DONE',
            message: 'Milestone already achieved',
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  const progressRouter = loadRouterWithMockOracle('../src/routes/progress.js', {
    getConnection: async () => mockConn,
  });

  await withServer('/api/progress', progressRouter, async (baseUrl) => {
    // Invalid params -> 400
    const badWeek = await requestJson(`${baseUrl}/tasks/10/week/0`, { token });
    assert.equal(badWeek.status, 400);

    // Non-owner roadmap -> 404
    const nonOwnerTasks = await requestJson(`${baseUrl}/tasks/99/week/1`, { token });
    assert.equal(nonOwnerTasks.status, 404);

    const nonOwnerMilestones = await requestJson(`${baseUrl}/milestones/99`, { token });
    assert.equal(nonOwnerMilestones.status, 404);

    // Owner roadmap -> 200
    const ownerTasks = await requestJson(`${baseUrl}/tasks/10/week/1`, { token });
    assert.equal(ownerTasks.status, 200);
    assert.equal(ownerTasks.data.tasks.length, 1);

    // ORA error never leaks to client
    const oraErr = await requestJson(`${baseUrl}/task/999/complete`, { method: 'POST', token });
    assert.equal(oraErr.status, 500);
    assert.ok(!JSON.stringify(oraErr.data).includes('ORA-'));

    // Non-owner task -> 404
    const notFoundTask = await requestJson(`${baseUrl}/task/50/complete`, { method: 'POST', token });
    assert.equal(notFoundTask.status, 404);

    // Milestone ALREADY_DONE preserves existing 200 { success: false, status: 'ALREADY_DONE' } contract
    const alreadyDone = await requestJson(`${baseUrl}/milestone/5/achieve`, { method: 'POST', token });
    assert.equal(alreadyDone.status, 200);
    assert.equal(alreadyDone.data.success, false);
    assert.equal(alreadyDone.data.status, 'ALREADY_DONE');
  });
});

