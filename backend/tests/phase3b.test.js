const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('node:http');
const path   = require('node:path');
const express = require('express');
const jwt    = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret-key';
process.env.PYTHON_ML_URL = 'http://localhost:5001';

const oracleModulePath   = path.resolve(__dirname, '../src/db/oracle.js');
const mlServicePath      = path.resolve(__dirname, '../src/services/mlService.js');
const mlRoutePath        = path.resolve(__dirname, '../src/routes/ml.js');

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

const makeCursor = (rows) => ({
  getRows: async () => rows,
  close: async () => {},
});

// ── Mock Oracle returns realistic learner progress data ─────────────
const mockOracleWithProgress = (overrides = {}) => {
  const streakCount = overrides.streakCount ?? 4;
  const taskPct = overrides.taskPct ?? 65;
  const milestonePct = overrides.milestonePct ?? 50;
  const overdueTasks = overrides.overdueTasks ?? 1;
  const roadmaps = overrides.roadmaps ?? [
    {
      ROADMAP_ID: 1,
      INTEREST_NAME: 'Python',
      CURRENT_WEEK: 3,
      TOTAL_WEEKS: 8,
      DONE_TASKS: 6,
      PENDING_TASKS: 4,
      PROGRESS_PCT: 60,
    },
    {
      ROADMAP_ID: 2,
      INTEREST_NAME: 'SQL',
      CURRENT_WEEK: 2,
      TOTAL_WEEKS: 6,
      DONE_TASKS: 4,
      PENDING_TASKS: 2,
      PROGRESS_PCT: 70,
    },
  ];

  const mockConn = {
    execute: async (sql, binds) => {
      if (sql.includes('PKG_PROGRESS.get_streak')) {
        return {
          outBinds: {
            streak: streakCount,
            done: 10,
            cur: makeCursor([]),
          },
        };
      }
      if (sql.includes('PKG_PROGRESS.get_analytics_summary')) {
        return {
          outBinds: {
            sumCur: makeCursor([{
              TOTAL_ROADMAPS: 2,
              ACTIVE_ROADMAPS: 2,
              COMPLETED_ROADMAPS: 0,
              TOTAL_TASKS: 20,
              DONE_TASKS: 13,
              PENDING_TASKS: 7,
              OVERDUE_TASKS: overdueTasks,
              OVERALL_TASK_PCT: taskPct,
              TOTAL_MILESTONES: 6,
              ACHIEVED_MILESTONES: 3,
              MILESTONE_PCT: milestonePct,
              HOURS_DONE: 12.5,
              HOURS_TOTAL: 20,
            }]),
            trendCur: makeCursor([]),
            compCur: makeCursor([]),
          },
        };
      }
      if (sql.includes('PKG_PROGRESS.get_dashboard_summary')) {
        return {
          outBinds: {
            cur: makeCursor(roadmaps),
          },
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    close: async () => {},
  };

  return { getConnection: async () => mockConn };
};

// ── Mock Python service responses ───────────────────────────────────
const mockPythonSuccess = {
  category: 'On Track',
  probabilities: { 'On Track': 0.85, 'At Risk': 0.1, 'Needs Attention': 0.05 },
  explanation: { path_conditions: ['task_completion_pct > 0.5'], feature_importance: {} },
};

const mockPythonNeedsAttention = {
  category: 'Needs Attention',
  probabilities: { 'On Track': 0.1, 'At Risk': 0.2, 'Needs Attention': 0.7 },
  explanation: { path_conditions: ['streak_count <= 0'], feature_importance: {} },
};

test('ML: successful classification returns category, probabilities, explanation', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async (features) => ({ status: 200, data: mockPythonSuccess }),
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.userId, 7);
    assert.equal(res.data.prediction.category, 'On Track');
    assert.ok(res.data.prediction.probabilities);
    assert.ok(res.data.explanation);
    assert.ok(res.data.features);
    assert.equal(res.data.features.task_completion_pct, 0.65);
    assert.equal(res.data.features.overdue_tasks, 1);
    assert.equal(res.data.features.streak_count, 4);
  });
});

test('ML: unauthenticated request returns 401', async () => {
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => ({ status: 200, data: mockPythonSuccess }),
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`);
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });
});

test('ML: no active roadmaps returns insufficient-data response without calling Python', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);
  let pythonCalled = false;

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({ roadmaps: [], streakCount: 0, taskPct: 0, milestonePct: 0, overdueTasks: 0 }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { pythonCalled = true; return { status: 200, data: mockPythonNeedsAttention }; },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, true);
    assert.equal(res.data.insufficientDataReason, 'no_active_roadmaps');
    assert.equal(res.data.roadmapsAnalyzed, 0);
    assert.equal(res.data.features.progress_vs_planned, null);
    assert.equal(pythonCalled, false, 'Python should not be called when there are no active roadmaps');
    assert.ok(res.data.message);
  });
});

test('ML: active roadmap with zero planned progress reports insufficient progress_vs_planned', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  // Roadmap exists but total_weeks = 0, so no planned data is available
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({
      roadmaps: [
        {
          ROADMAP_ID: 1,
          INTEREST_NAME: 'Python',
          CURRENT_WEEK: 0,
          TOTAL_WEEKS: 0,
          DONE_TASKS: 0,
          PENDING_TASKS: 0,
          PROGRESS_PCT: 0,
        },
      ],
      streakCount: 0,
      taskPct: 0,
      milestonePct: 0,
      overdueTasks: 0,
    }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async (features) => {
        assert.equal(features.progress_vs_planned, 0, 'progress_vs_planned sent to Python should be 0 when null');
        return { status: 200, data: mockPythonNeedsAttention };
      },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, true);
    assert.equal(res.data.insufficientDataReason, 'no_planned_progress_data');
    assert.equal(res.data.roadmapsAnalyzed, 1);
    assert.equal(res.data.features.progress_vs_planned, null, 'progress_vs_planned reported as null when insufficient');
    assert.equal(res.data.prediction.category, 'Needs Attention');
  });
});

test('ML: mixed roadmaps (one with planned data, one without) averages over valid roadmaps only', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  // One roadmap has total_weeks > 0 (valid planned data), the other does not.
  // avgPlannedRatio should divide by plannedRoadmapCount (1), not roadmapCount (2).
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({
      roadmaps: [
        {
          ROADMAP_ID: 1,
          INTEREST_NAME: 'Python',
          CURRENT_WEEK: 4,
          TOTAL_WEEKS: 8,
          DONE_TASKS: 6,
          PENDING_TASKS: 4,
          PROGRESS_PCT: 60,
        },
        {
          ROADMAP_ID: 2,
          INTEREST_NAME: 'SQL',
          CURRENT_WEEK: 0,
          TOTAL_WEEKS: 0,
          DONE_TASKS: 0,
          PENDING_TASKS: 0,
          PROGRESS_PCT: 0,
        },
      ],
      streakCount: 4,
      taskPct: 65,
      milestonePct: 50,
      overdueTasks: 1,
    }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async (features) => {
        // planned ratio = 4/8 = 0.5; task_completion_pct = 0.65; ratio = 0.65/0.5 = 1.3
        assert.equal(features.progress_vs_planned, 1.3, 'progress_vs_planned should average over valid roadmaps only');
        return { status: 200, data: mockPythonSuccess };
      },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, false);
    assert.equal(res.data.roadmapsAnalyzed, 2);
    assert.equal(res.data.features.progress_vs_planned, 1.3, 'reported progress_vs_planned should average over valid roadmaps only');
    assert.equal(res.data.prediction.category, 'On Track');
  });
});

test('ML: completed-only roadmaps returns insufficient data (no active roadmaps)', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);
  let pythonCalled = false;

  // get_dashboard_summary filters by status='active', so completed roadmaps are excluded
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({ roadmaps: [], streakCount: 0, taskPct: 50, milestonePct: 30, overdueTasks: 2 }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { pythonCalled = true; return { status: 200, data: mockPythonNeedsAttention }; },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, true);
    assert.equal(res.data.insufficientDataReason, 'no_active_roadmaps');
    assert.equal(res.data.roadmapsAnalyzed, 0);
    assert.equal(pythonCalled, false, 'Python should not be called when there are no active roadmaps');
  });
});

test('ML: paused roadmaps returns insufficient data (no active roadmaps)', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);
  let pythonCalled = false;

  // Paused roadmaps are also excluded by get_dashboard_summary (status='active')
  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({ roadmaps: [], streakCount: 3, taskPct: 40, milestonePct: 20, overdueTasks: 1 }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { pythonCalled = true; return { status: 200, data: mockPythonNeedsAttention }; },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, true);
    assert.equal(res.data.insufficientDataReason, 'no_active_roadmaps');
    assert.equal(res.data.roadmapsAnalyzed, 0);
    assert.equal(pythonCalled, false);
  });
});

test('ML: deactivated interest roadmaps returns insufficient data', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);
  let pythonCalled = false;

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress({ roadmaps: [], streakCount: 5, taskPct: 60, milestonePct: 40, overdueTasks: 0 }),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { pythonCalled = true; return { status: 200, data: mockPythonNeedsAttention }; },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.insufficientData, true);
    assert.equal(res.data.insufficientDataReason, 'no_active_roadmaps');
    assert.equal(res.data.roadmapsAnalyzed, 0);
    assert.equal(pythonCalled, false);
  });
});

test('ML: invalid Python response returns 502', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => ({ status: 200, data: { foo: 'bar' } }),
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 502);
    assert.equal(res.data.success, false);
    assert.equal(res.data.message, 'Invalid response from ML prediction service');
  });
});

test('ML: Python service timeout returns 503', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { throw new Error('ML service request timed out'); },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 503);
    assert.equal(res.data.success, false);
    assert.equal(res.data.message, 'ML prediction request timed out');
  });
});

test('ML: Python service unavailable returns 503', async () => {
  const token = jwt.sign({ userId: 7, email: 'u7@example.com', fullName: 'User Seven' }, process.env.JWT_SECRET);

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:5001'); },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    const res = await requestJson(`${baseUrl}/api/ml/progress-status`, { token });
    assert.equal(res.status, 503);
    assert.equal(res.data.success, false);
    assert.equal(res.data.message, 'ML prediction service unavailable');
  });
});

test('ML: user ID comes from auth middleware, never from request', async () => {
  const ownerToken = jwt.sign({ userId: 42, email: 'owner@example.com', fullName: 'Owner' }, process.env.JWT_SECRET);
  let receivedFeatures = null;

  require.cache[oracleModulePath] = {
    id: oracleModulePath,
    filename: oracleModulePath,
    loaded: true,
    exports: mockOracleWithProgress(),
  };
  require.cache[mlServicePath] = {
    id: mlServicePath,
    filename: mlServicePath,
    loaded: true,
    exports: {
      callPythonPredict: async (features) => {
        receivedFeatures = features;
        return { status: 200, data: mockPythonSuccess };
      },
      PYTHON_ML_URL: process.env.PYTHON_ML_URL,
      ML_REQUEST_TIMEOUT_MS: 10000,
    },
  };
  delete require.cache[mlRoutePath];
  const mlRouter = require(mlRoutePath);

  await withServer([['/api/ml', mlRouter]], async (baseUrl) => {
    // Even if a different userId were sent in the body/query, auth sets req.user.userId = 42
    const res = await requestJson(`${baseUrl}/api/ml/progress-status?userId=999`, {
      token: ownerToken,
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.userId, 42);
    assert.notEqual(res.data.userId, 999);
  });
});
