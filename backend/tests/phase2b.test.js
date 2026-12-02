const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-key';

const oracleModulePath = path.resolve(__dirname, '../src/db/oracle.js');
const roadmapRoutePath = path.resolve(__dirname, '../src/routes/roadmap.js');

const withServer = async (router, fn) => {
  const app = express();
  app.use(express.json());
  app.use('/api/roadmap', router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}/api/roadmap`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const requestJson = async (url, { method = 'POST', token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};

test('Phase 2B: regeneration & deactivation workflows, ownership, rollback, and state preservation', async () => {
  const ownerToken    = jwt.sign({ userId: 7, email: 'owner@example.com', fullName: 'Owner' }, process.env.JWT_SECRET);
  const nonOwnerToken = jwt.sign({ userId: 99, email: 'other@example.com', fullName: 'Other' }, process.env.JWT_SECRET);

  // Simulated in-memory DB state to assert preservation & rollback
  let state = {
    interests: {
      10: {
        INTEREST_ID: 10,
        USER_ID: 7,
        INTEREST_NAME: 'Python Programming',
        SKILL_LEVEL: 'beginner',
        TARGET_WEEKS: 8,
        DEPTH_ANSWERS: JSON.stringify({ goal: 'Build personal projects', time: '4–7 hours' }),
        IS_ACTIVE: 1,
      },
    },
    roadmaps: [
      { ROADMAP_ID: 100, INTEREST_ID: 10, USER_ID: 7, STATUS: 'active', TOTAL_WEEKS: 8 },
    ],
    tasks: [
      { TASK_ID: 1, ROADMAP_ID: 100, IS_COMPLETED: 1 },
    ],
    milestones: [
      { MILESTONE_ID: 1, ROADMAP_ID: 100, IS_ACHIEVED: 1 },
    ],
    logs: [
      { ACTION_TYPE: 'TASK_COMPLETE', REFERENCE_ID: 1 },
    ],
    nextRoadmapId: 101,
    nextTaskId: 2,
    nextMilestoneId: 2,
  };

  let failInsertTask = false;
  const txLog = [];

  const cloneState = () => JSON.parse(JSON.stringify(state));

  const createMockOracle = () => {
    const buildConn = (workingState) => ({
      execute: async (sql, binds) => {
        if (sql.includes('PKG_ROADMAP.get_interest_by_id')) {
          const row = workingState.interests[binds.iid];
          const rows = row && row.USER_ID === binds.uid ? [row] : [];
          return {
            outBinds: {
              cur: { getRows: async () => rows, close: async () => {} },
            },
          };
        }

        if (sql.includes('PKG_ROADMAP.regenerate_interest')) {
          assert.equal(binds.commit, 0);
          const interest = workingState.interests[binds.iid];
          if (!interest || interest.USER_ID !== binds.uid) {
            return { outBinds: { rmId: null, status: 'NOT_FOUND' } };
          }
          if (interest.IS_ACTIVE === 0) {
            return { outBinds: { rmId: null, status: 'INACTIVE' } };
          }
          interest.SKILL_LEVEL = binds.level;
          interest.TARGET_WEEKS = binds.weeks;
          interest.DEPTH_ANSWERS = binds.answers;
          for (const rm of workingState.roadmaps) {
            if (rm.INTEREST_ID === binds.iid && rm.USER_ID === binds.uid && rm.STATUS === 'active') {
              rm.STATUS = 'paused';
            }
          }
          const newId = workingState.nextRoadmapId++;
          workingState.roadmaps.push({
            ROADMAP_ID: newId,
            INTEREST_ID: binds.iid,
            USER_ID: binds.uid,
            STATUS: 'active',
            TOTAL_WEEKS: binds.weeks,
          });
          workingState.logs.push({ ACTION_TYPE: 'ROADMAP_REGENERATED', REFERENCE_ID: binds.iid });
          return { outBinds: { rmId: newId, status: 'SUCCESS' } };
        }

        if (sql.includes('PKG_PROGRESS.insert_task')) {
          assert.equal(binds.commit, 0);
          if (failInsertTask) {
            throw new Error('ORA-01653: unable to extend table');
          }
          const tid = workingState.nextTaskId++;
          workingState.tasks.push({ TASK_ID: tid, ROADMAP_ID: binds.rmId, IS_COMPLETED: 0 });
          return { outBinds: { tid } };
        }

        if (sql.includes('PKG_PROGRESS.insert_milestone')) {
          assert.equal(binds.commit, 0);
          const mid = workingState.nextMilestoneId++;
          workingState.milestones.push({ MILESTONE_ID: mid, ROADMAP_ID: binds.rmId, IS_ACHIEVED: 0 });
          return { outBinds: { mid } };
        }

        if (sql.includes('PKG_ROADMAP.deactivate_interest')) {
          const interest = workingState.interests[binds.iid];
          if (!interest || interest.USER_ID !== binds.uid) {
            return { outBinds: { status: 'NOT_FOUND' } };
          }
          if (interest.IS_ACTIVE === 0) {
            return { outBinds: { status: 'ALREADY_DEACTIVATED' } };
          }
          interest.IS_ACTIVE = 0;
          for (const rm of workingState.roadmaps) {
            if (rm.INTEREST_ID === binds.iid && rm.USER_ID === binds.uid && rm.STATUS === 'active') {
              rm.STATUS = 'paused';
            }
          }
          workingState.logs.push({ ACTION_TYPE: 'INTEREST_DEACTIVATED', REFERENCE_ID: binds.iid });
          return { outBinds: { status: 'SUCCESS' } };
        }

        throw new Error(`Unexpected SQL: ${sql}`);
      },
      close: async () => {},
    });

    return {
      getConnection: async () => buildConn(state),
      withTransaction: async (work) => {
        const snapshot = cloneState();
        const conn = buildConn(snapshot);
        try {
          const result = await work(conn);
          state = snapshot;
          txLog.push('commit');
          return result;
        } catch (err) {
          txLog.push('rollback');
          throw err;
        }
      },
    };
  };

  delete require.cache[roadmapRoutePath];
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: createMockOracle(),
  };
  const roadmapRouter = require(roadmapRoutePath);

  await withServer(roadmapRouter, async (baseUrl) => {
    // 1. Invalid ID -> 400
    const invalidId = await requestJson(`${baseUrl}/interest/abc/regenerate`, { token: ownerToken });
    assert.equal(invalidId.status, 400);

    // 2. Non-owner regeneration -> 404
    const nonOwnerRegen = await requestJson(`${baseUrl}/interest/10/regenerate`, {
      token: nonOwnerToken,
      body: { targetWeeks: 6 },
    });
    assert.equal(nonOwnerRegen.status, 404);

    // 3. Regeneration failure rolls back atomically & preserves existing active roadmap
    failInsertTask = true;
    const failedRegen = await requestJson(`${baseUrl}/interest/10/regenerate`, {
      token: ownerToken,
      body: { skillLevel: 'intermediate', targetWeeks: 6 },
    });
    assert.equal(failedRegen.status, 500);
    assert.ok(!JSON.stringify(failedRegen.data).includes('ORA-'));
    assert.equal(state.roadmaps.length, 1);
    assert.equal(state.roadmaps[0].STATUS, 'active');
    assert.equal(txLog[txLog.length - 1], 'rollback');

    // 4. Successful regeneration pauses old roadmap, preserves old tasks/milestones/logs, creates new ones
    failInsertTask = false;
    const okRegen = await requestJson(`${baseUrl}/interest/10/regenerate`, {
      token: ownerToken,
      body: { skillLevel: 'intermediate', targetWeeks: 4 },
    });
    assert.equal(okRegen.status, 200);
    assert.equal(okRegen.data.success, true);
    assert.equal(okRegen.data.roadmapId, 101);
    assert.equal(okRegen.data.roadmap.totalWeeks, 4);
    assert.equal(state.roadmaps.length, 2);
    assert.equal(state.roadmaps[0].STATUS, 'paused');
    assert.equal(state.roadmaps[1].STATUS, 'active');
    // Historical completed task & milestone on roadmap 100 remain untouched
    assert.equal(state.tasks.find((t) => t.TASK_ID === 1).IS_COMPLETED, 1);
    assert.equal(state.milestones.find((m) => m.MILESTONE_ID === 1).IS_ACHIEVED, 1);
    assert.ok(state.tasks.filter((t) => t.ROADMAP_ID === 101).length > 0);
    assert.ok(state.milestones.filter((m) => m.ROADMAP_ID === 101).length === 1);

    // 5. Non-owner deactivation -> 404
    const nonOwnerDeact = await requestJson(`${baseUrl}/interest/10/deactivate`, {
      token: nonOwnerToken,
    });
    assert.equal(nonOwnerDeact.status, 404);

    // 6. Active interest deactivation -> 200, pauses active roadmap, preserves all records
    const okDeact = await requestJson(`${baseUrl}/interest/10/deactivate`, {
      token: ownerToken,
    });
    assert.equal(okDeact.status, 200);
    assert.equal(okDeact.data.success, true);
    assert.equal(state.interests[10].IS_ACTIVE, 0);
    assert.ok(state.roadmaps.every((r) => r.STATUS !== 'active'));
    assert.equal(state.tasks.find((t) => t.TASK_ID === 1).IS_COMPLETED, 1);
    assert.ok(state.logs.some((l) => l.ACTION_TYPE === 'INTEREST_DEACTIVATED'));

    // 7. Repeated deactivation -> 409
    const repeatDeact = await requestJson(`${baseUrl}/interest/10/deactivate`, {
      token: ownerToken,
    });
    assert.equal(repeatDeact.status, 409);

    // 8. Regenerating a deactivated interest -> 409
    const regenDeactivated = await requestJson(`${baseUrl}/interest/10/regenerate`, {
      token: ownerToken,
      body: { targetWeeks: 4 },
    });
    assert.equal(regenDeactivated.status, 409);
  });
});

