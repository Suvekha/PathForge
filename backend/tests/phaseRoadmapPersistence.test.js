const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const fs     = require('node:fs');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-key';

const oracleModulePath  = path.resolve(__dirname, '../src/db/oracle.js');
const roadmapRoutePath  = path.resolve(__dirname, '../src/routes/roadmap.js');
const sql03Path = path.resolve(__dirname, '../../database/03_pkg_roadmap.sql');
const sql04Path = path.resolve(__dirname, '../../database/04_pkg_progress_triggers.sql');

const loadRoadmapRouter = (mockOracle) => {
  delete require.cache[roadmapRoutePath];
  require.cache[oracleModulePath] = {
    id: oracleModulePath, filename: oracleModulePath, loaded: true, exports: mockOracle,
  };
  return require(roadmapRoutePath);
};

const withServer = async (app, fn) => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try { await fn(`http://127.0.0.1:${port}`); }
  finally { await new Promise((r) => server.close(r)); }
};

const postJson = async (url, token, body) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
};

// ── Repo SQL must expose the signatures the backend binds ─────
test('repo SQL: procedures use p_commit and required procedures exist', () => {
  const sql = fs.readFileSync(sql03Path, 'utf8') + '\n' + fs.readFileSync(sql04Path, 'utf8');

  // Atomic persistence relies on p_commit OUT control in these four procedures.
  for (const proc of ['save_interest', 'create_roadmap', 'insert_task', 'insert_milestone']) {
    const idx = sql.indexOf('PROCEDURE ' + proc);
    assert.ok(idx >= 0, `${proc} should be declared`);
    const window = sql.slice(idx, idx + 800);
    assert.ok(/p_commit\s+IN\s+NUMBER/.test(window), `${proc} must declare p_commit IN NUMBER`);
  }

  // Endpoints the backend calls that were missing from the stale deployment.
  for (const proc of ['get_interest_by_id', 'get_roadmap_history', 'get_audit_history', 'get_analytics_summary']) {
    assert.ok(sql.includes(proc), `${proc} must exist in repo SQL`);
  }
});

// ── Route must call the new (p_commit) signatures and succeed ─
test('POST /api/roadmap/interest binds p_commit=0 and returns 201', async () => {
  const captured = [];
  const mockConn = {
    execute: async (sql, binds) => {
      captured.push({ sql, binds });
      if (sql.includes('PKG_ROADMAP.save_interest')) {
        return { outBinds: { intId: 7, status: 'SUCCESS', message: 'OK' } };
      }
      if (sql.includes('PKG_ROADMAP.create_roadmap')) {
        return { outBinds: { rmId: 9, status: 'SUCCESS' } };
      }
      if (sql.includes('PKG_PROGRESS.insert_task')) {
        return { outBinds: { tid: 1 } };
      }
      if (sql.includes('PKG_PROGRESS.insert_milestone')) {
        return { outBinds: { mid: 1 } };
      }
      throw new Error('Unexpected SQL: ' + sql);
    },
    commit: async () => {},
    rollback: async () => {},
    close: async () => {},
  };
  const mockOracle = {
    getConnection: async () => mockConn,
    withTransaction: async (work) => {
      const c = await mockOracle.getConnection();
      try { const r = await work(c); await c.commit(); return r; }
      catch (e) { await c.rollback(); throw e; }
      finally { await c.close(); }
    },
  };

  const router = loadRoadmapRouter(mockOracle);
  const app = express();
  app.use(express.json());
  app.use('/api/roadmap', router);

  const token = jwt.sign({ userId: 1 }, process.env.JWT_SECRET, { expiresIn: '5m' });

  await withServer(app, async (baseUrl) => {
    const res = await postJson(`${baseUrl}/api/roadmap/interest`, token, {
      interestName: 'Regression Topic', skillLevel: 'beginner', targetWeeks: 8,
      depthAnswers: { goal: 'Build personal projects' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.equal(res.data.roadmapId, 9);
    assert.equal(res.data.interestId, 7);

    const saveCall = captured.find((c) => c.sql.includes('PKG_ROADMAP.save_interest'));
    assert.ok(saveCall, 'save_interest should be called');
    assert.ok(saveCall.sql.includes('p_commit'), 'save_interest call must bind p_commit');
    assert.equal(saveCall.binds.commit, 0, 'p_commit must be 0 (atomic, no internal commit)');

    const taskCall = captured.find((c) => c.sql.includes('PKG_PROGRESS.insert_task'));
    assert.ok(taskCall && taskCall.binds.commit === 0, 'insert_task must bind p_commit=0');
  });
});