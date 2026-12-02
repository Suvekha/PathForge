const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-key';

const oracleModulePath   = path.resolve(__dirname, '../src/db/oracle.js');
const roadmapRoutePath   = path.resolve(__dirname, '../src/routes/roadmap.js');
const progressRoutePath  = path.resolve(__dirname, '../src/routes/progress.js');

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
  return { status: res.status, data: await res.json() };
};

test('Phase 2C: roadmap history, week advancement guards, audit filtering, analytics, and duplicate prevention', async () => {
  const user7Token  = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);
  const user99Token = jwt.sign({ userId: 99, email: 'u99@example.com', fullName: 'User 99' }, process.env.JWT_SECRET);

  const dbState = {
    roadmaps: [
      { ROADMAP_ID: 1, USER_ID: 7, INTEREST_NAME: 'Python', SKILL_LEVEL: 'beginner', CURRENT_WEEK: 1, TOTAL_WEEKS: 2, STATUS: 'active', EFFECTIVE_STATUS: 'active', PROGRESS_PCT: 50, MILESTONE_PCT: 0 },
      { ROADMAP_ID: 2, USER_ID: 7, INTEREST_NAME: 'SQL', SKILL_LEVEL: 'intermediate', CURRENT_WEEK: 4, TOTAL_WEEKS: 4, STATUS: 'completed', EFFECTIVE_STATUS: 'completed', PROGRESS_PCT: 100, MILESTONE_PCT: 100 },
      { ROADMAP_ID: 3, USER_ID: 7, INTEREST_NAME: 'Rust', SKILL_LEVEL: 'beginner', CURRENT_WEEK: 1, TOTAL_WEEKS: 6, STATUS: 'paused', EFFECTIVE_STATUS: 'deactivated', PROGRESS_PCT: 12.5, MILESTONE_PCT: 0 },
      { ROADMAP_ID: 9, USER_ID: 99, INTEREST_NAME: 'Other', SKILL_LEVEL: 'advanced', CURRENT_WEEK: 1, TOTAL_WEEKS: 4, STATUS: 'active', EFFECTIVE_STATUS: 'active', PROGRESS_PCT: 0, MILESTONE_PCT: 0 },
    ],
    tasks: {
      10: { USER_ID: 7, IS_COMPLETED: 0, STREAK: 2 },
    },
    logs: [
      { LOG_ID: 1, USER_ID: 7, ROADMAP_ID: 1, INTEREST_NAME: 'Python', ACTION_TYPE: 'ROADMAP_CREATED', OLD_VALUE: null, NEW_VALUE: '2w', LOG_MESSAGE: 'Created' },
      { LOG_ID: 2, USER_ID: 7, ROADMAP_ID: 1, INTEREST_NAME: 'Python', ACTION_TYPE: 'TASK_COMPLETE', OLD_VALUE: '0', NEW_VALUE: '1', LOG_MESSAGE: 'Completed task' },
      { LOG_ID: 3, USER_ID: 7, ROADMAP_ID: 3, INTEREST_NAME: 'Rust', ACTION_TYPE: 'INTEREST_DEACTIVATED', OLD_VALUE: 'active', NEW_VALUE: 'deactivated', LOG_MESSAGE: 'Deactivated Rust' },
      { LOG_ID: 4, USER_ID: 99, ROADMAP_ID: 9, INTEREST_NAME: 'Other', ACTION_TYPE: 'TASK_COMPLETE', OLD_VALUE: '0', NEW_VALUE: '1', LOG_MESSAGE: 'Other user' },
    ],
  };

  const makeCursor = (rows) => ({
    getRows: async () => rows,
    close: async () => {},
  });

  const mockConn = {
    execute: async (sql, binds) => {
      if (sql.includes('PKG_ROADMAP.get_roadmap_history')) {
        return {
          outBinds: {
            cur: makeCursor(dbState.roadmaps.filter((r) => r.USER_ID === binds.uid)),
          },
        };
      }

      if (sql.includes('PKG_ROADMAP.advance_week')) {
        const rm = dbState.roadmaps.find((r) => r.ROADMAP_ID === binds.rid && r.USER_ID === binds.uid);
        if (!rm) return { outBinds: { status: 'NOT_FOUND' } };
        if (rm.STATUS === 'paused') return { outBinds: { status: 'PAUSED' } };
        if (rm.STATUS === 'completed') return { outBinds: { status: 'ALREADY_COMPLETED' } };
        if (rm.CURRENT_WEEK >= rm.TOTAL_WEEKS) {
          rm.STATUS = 'completed';
          return { outBinds: { status: 'COMPLETED' } };
        }
        rm.CURRENT_WEEK += 1;
        return { outBinds: { status: 'ADVANCED' } };
      }

      if (sql.includes('PKG_PROGRESS.mark_task_complete')) {
        const t = dbState.tasks[binds.tid];
        if (!t || t.USER_ID !== binds.uid) {
          return { outBinds: { status: 'ERROR', message: 'Task not found', streak: 0, allDone: 0 } };
        }
        if (t.IS_COMPLETED === 1) {
          return { outBinds: { status: 'ALREADY_DONE', message: 'Task was already completed', streak: t.STREAK, allDone: 0 } };
        }
        t.IS_COMPLETED = 1;
        return { outBinds: { status: 'SUCCESS', message: 'Task marked complete', streak: t.STREAK, allDone: 1 } };
      }

      if (sql.includes('PKG_PROGRESS.get_audit_history')) {
        const filtered = dbState.logs.filter((l) => {
          if (l.USER_ID !== binds.uid) return false;
          if (binds.actionType && l.ACTION_TYPE !== binds.actionType) return false;
          if (binds.rid && l.ROADMAP_ID !== binds.rid) return false;
          return true;
        });
        return { outBinds: { cur: makeCursor(filtered.slice(0, binds.lim)) } };
      }

      if (sql.includes('PKG_PROGRESS.get_analytics_summary')) {
        assert.equal(binds.uid, 7);
        return {
          outBinds: {
            sumCur: makeCursor([{
              TOTAL_ROADMAPS: 3, ACTIVE_ROADMAPS: 1, COMPLETED_ROADMAPS: 1,
              TOTAL_TASKS: 10, DONE_TASKS: 6, PENDING_TASKS: 4, OVERDUE_TASKS: 1,
              OVERALL_TASK_PCT: 60, TOTAL_MILESTONES: 4, ACHIEVED_MILESTONES: 2,
              MILESTONE_PCT: 50, HOURS_DONE: 12.5, HOURS_TOTAL: 20,
            }]),
            trendCur: makeCursor([
              { WEEK_START: '2026-11-30', TASKS_COMPLETED: 4, HOURS_COMPLETED: 8 },
              { WEEK_START: '2026-11-23', TASKS_COMPLETED: 2, HOURS_COMPLETED: 4.5 },
            ]),
            compCur: makeCursor(dbState.roadmaps.filter((r) => r.USER_ID === binds.uid)),
          },
        };
      }

      if (sql.includes('PKG_PROGRESS.get_streak')) {
        // Simulates missed learning days -> effective streak = 0
        return {
          outBinds: {
            streak: 0,
            done: 6,
            cur: makeCursor([]),
          },
        };
      }

      if (sql.includes('RPT_WEEKLY_SUMMARY')) {
        return { outBinds: { cur: makeCursor([{ INTEREST_NAME: 'Python', TASKS_DONE: 1, TASKS_PENDING: 1 }]) } };
      }

      if (sql.includes('RPT_OVERDUE_TASKS')) {
        return { outBinds: { cur: makeCursor([{ TASK_ID: 11, TASK_TITLE: 'Overdue Task', DAYS_OVERDUE: 3, INTEREST_NAME: 'Python' }]) } };
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: { getConnection: async () => mockConn, withTransaction: async (fn) => fn(mockConn) },
  };
  delete require.cache[roadmapRoutePath];
  delete require.cache[progressRoutePath];

  const roadmapRouter  = require(roadmapRoutePath);
  const progressRouter = require(progressRoutePath);

  await withServer(
    [['/api/roadmap', roadmapRouter], ['/api/progress', progressRouter]],
    async (baseUrl) => {
      // 1. History retrieval is owner-scoped and preserves all statuses
      const hist7 = await requestJson(`${baseUrl}/api/roadmap/history`, { token: user7Token });
      assert.equal(hist7.status, 200);
      assert.equal(hist7.data.history.length, 3);
      assert.deepEqual(
        hist7.data.history.map((h) => h.EFFECTIVE_STATUS),
        ['active', 'completed', 'deactivated']
      );

      const hist99 = await requestJson(`${baseUrl}/api/roadmap/history`, { token: user99Token });
      assert.equal(hist99.data.history.length, 1);

      // 2. Week advancement: active advances -> completes -> already completed returns 409; paused returns 409
      const adv1 = await requestJson(`${baseUrl}/api/roadmap/1/advance-week`, { method: 'POST', token: user7Token });
      assert.equal(adv1.status, 200);
      assert.equal(adv1.data.status, 'ADVANCED');

      const adv2 = await requestJson(`${baseUrl}/api/roadmap/1/advance-week`, { method: 'POST', token: user7Token });
      assert.equal(adv2.status, 200);
      assert.equal(adv2.data.status, 'COMPLETED');

      const advAgain = await requestJson(`${baseUrl}/api/roadmap/1/advance-week`, { method: 'POST', token: user7Token });
      assert.equal(advAgain.status, 409);

      const advPaused = await requestJson(`${baseUrl}/api/roadmap/3/advance-week`, { method: 'POST', token: user7Token });
      assert.equal(advPaused.status, 409);

      // 3. Duplicate task completion prevented gracefully
      const firstComplete = await requestJson(`${baseUrl}/api/progress/task/10/complete`, { method: 'POST', token: user7Token, body: { taskTitle: 'T1' } });
      assert.equal(firstComplete.status, 200);
      assert.equal(firstComplete.data.status, 'SUCCESS');
      assert.equal(firstComplete.data.allWeekDone, true);

      const dupComplete = await requestJson(`${baseUrl}/api/progress/task/10/complete`, { method: 'POST', token: user7Token, body: { taskTitle: 'T1' } });
      assert.equal(dupComplete.status, 200);
      assert.equal(dupComplete.data.status, 'ALREADY_DONE');
      assert.equal(dupComplete.data.alreadyDone, true);
      assert.equal(dupComplete.data.allWeekDone, false);

      // 4. Audit history filtering & validation
      const badFilter = await requestJson(`${baseUrl}/api/progress/history?roadmapId=abc`, { token: user7Token });
      assert.equal(badFilter.status, 400);

      const badAction = await requestJson(`${baseUrl}/api/progress/history?actionType=DROP%20TABLE`, { token: user7Token });
      assert.equal(badAction.status, 400);

      const filteredLogs = await requestJson(`${baseUrl}/api/progress/history?actionType=INTEREST_DEACTIVATED`, { token: user7Token });
      assert.equal(filteredLogs.status, 200);
      assert.equal(filteredLogs.data.logs.length, 1);
      assert.equal(filteredLogs.data.logs[0].OLD_VALUE, 'active');
      assert.equal(filteredLogs.data.logs[0].NEW_VALUE, 'deactivated');

      // 5. Analytics endpoint returns summary, reversed chronological weekly trend, roadmap comparison, reporting & missed-day streak (0)
      const analyticsRes = await requestJson(`${baseUrl}/api/progress/analytics`, { token: user7Token });
      assert.equal(analyticsRes.status, 200);
      assert.equal(analyticsRes.data.analytics.summary.OVERALL_TASK_PCT, 60);
      assert.equal(analyticsRes.data.analytics.summary.MILESTONE_PCT, 50);
      assert.equal(analyticsRes.data.analytics.streak, 0);
      assert.equal(analyticsRes.data.analytics.weeklyTrend[0].WEEK_START, '2026-11-23');
      assert.equal(analyticsRes.data.analytics.roadmapComparison.length, 3);
      assert.equal(analyticsRes.data.analytics.overdueTasks.length, 1);
    }
  );
});

