/**
 * routes/ml.js
 * Integrates the Python Decision Tree ML service with the Express backend.
 *
 * GET /api/ml/progress-status
 *   Authenticated. Retrieves the logged-in learner's real progress data from
 *   Oracle, calculates the six model features, calls the Python ML service,
 *   and returns the predicted progress category with probabilities and
 *   explanation. No user ID is accepted from the request; the ID comes from
 *   the JWT auth middleware.
 */

const express = require('express');
const oracledb = require('oracledb');
const auth = require('../middleware/auth');
const { getConnection } = require('../db/oracle');
const { callPythonPredict } = require('../services/mlService');
const { sanitizeClientMessage } = require('../utils/validators');

const router = express.Router();
router.use(auth);

const readCursorRows = async (cursor) => {
  if (!cursor) return [];
  try {
    return await cursor.getRows();
  } finally {
    await cursor.close();
  }
};

const safeNumber = (val, defaultVal = 0) => {
  const num = Number(val);
  return Number.isFinite(num) ? num : defaultVal;
};

/**
 * Calculate the six features expected by the Python Decision Tree model
 * from real Oracle data. All values are derived from existing procedures;
 * nothing is fabricated.
 *
 * @param {number} userId
 * @param {object} conn Oracle connection
 * @returns {Promise<Object>} The six feature values plus raw inputs
 */
const calculateFeatures = async (userId, conn) => {
  // ── Streak from PKG_PROGRESS.get_streak ─────────────────────────
  const streakRes = await conn.execute(
    `BEGIN PKG_PROGRESS.get_streak(
       p_user_id    => :uid,
       p_streak     => :streak,
       p_total_done => :done,
       p_cursor     => :cur
     ); END;`,
    {
      uid:    userId,
      streak: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      done:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      cur:    { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
    }
  );
  const streakCount = safeNumber(streakRes.outBinds.streak);

  // ── Aggregate task/milestone stats from PKG_PROGRESS.get_analytics_summary
  const analyticsRes = await conn.execute(
    `BEGIN PKG_PROGRESS.get_analytics_summary(
       p_user_id                   => :uid,
       p_summary_cursor            => :sumCur,
       p_weekly_trend_cursor       => :trendCur,
       p_roadmap_comparison_cursor => :compCur
     ); END;`,
    {
      uid:      userId,
      sumCur:   { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      trendCur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      compCur:  { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
    }
  );
  await readCursorRows(analyticsRes.outBinds.trendCur);
  await readCursorRows(analyticsRes.outBinds.compCur);
  const summaryRows = await readCursorRows(analyticsRes.outBinds.sumCur);
  const summary = summaryRows[0] || {};

  const taskCompletionPct = safeNumber(summary.OVERALL_TASK_PCT, 0) / 100;
  const milestoneCompletionPct = safeNumber(summary.MILESTONE_PCT, 0) / 100;
  const overdueTasks = safeNumber(summary.OVERDUE_TASKS, 0);

  // ── Per-roadmap planning data from PKG_PROGRESS.get_dashboard_summary
  const dashboardRes = await conn.execute(
    `BEGIN PKG_PROGRESS.get_dashboard_summary(p_user_id => :uid, p_cursor => :cur); END;`,
    {
      uid: userId,
      cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
    }
  );
  const roadmaps = await readCursorRows(dashboardRes.outBinds.cur);

  let totalDoneThisWeek = 0;
  let totalPendingThisWeek = 0;
  let totalPlannedRatio = 0;
  let roadmapCount = 0;
  let plannedRoadmapCount = 0;
  let hasPlannedData = false;

  for (const rm of roadmaps) {
    const done = safeNumber(rm.DONE_TASKS, 0);
    const pending = safeNumber(rm.PENDING_TASKS, 0);
    totalDoneThisWeek += done;
    totalPendingThisWeek += pending;

    const currentWeek = safeNumber(rm.CURRENT_WEEK, 0);
    const totalWeeks = safeNumber(rm.TOTAL_WEEKS, 0);
    roadmapCount += 1;
    if (totalWeeks > 0) {
      totalPlannedRatio += currentWeek / totalWeeks;
      plannedRoadmapCount += 1;
      hasPlannedData = true;
    }
  }

  const totalThisWeek = totalDoneThisWeek + totalPendingThisWeek;
  const weeklyCompletionRate = totalThisWeek > 0
    ? totalDoneThisWeek / totalThisWeek
    : 0;

  const avgPlannedRatio = plannedRoadmapCount > 0 ? totalPlannedRatio / plannedRoadmapCount : 0;

  // progress_vs_planned is only meaningful when we have planned progress data.
  // When no roadmap has a defined total_weeks, the ratio cannot be calculated
  // and we report null (insufficient data) instead of fabricating a zero.
  let progressVsPlanned = null;
  if (hasPlannedData) {
    if (!Number.isFinite(avgPlannedRatio) || avgPlannedRatio <= Number.EPSILON) {
      progressVsPlanned = 0;
    } else {
      const ratio = taskCompletionPct / avgPlannedRatio;
      progressVsPlanned = Number.isFinite(ratio) ? ratio : 0;
    }
  }

  const features = {
    task_completion_pct:    safeNumber(taskCompletionPct),
    weekly_completion_rate: safeNumber(weeklyCompletionRate),
    overdue_tasks:          safeNumber(overdueTasks),
    streak_count:           safeNumber(streakCount),
    milestone_completion_pct: safeNumber(milestoneCompletionPct),
    progress_vs_planned:    progressVsPlanned,
  };

  return { features, roadmapCount, hasPlannedData, totalTasks: safeNumber(summary.TOTAL_TASKS), totalMilestones: safeNumber(summary.TOTAL_MILESTONES) };
};

/**
 * POST to Python ML service and validate the response shape.
 */
const getMlPrediction = async (features) => {
  const mlResult = await callPythonPredict(features);

  if (!mlResult.data || typeof mlResult.data.category !== 'string') {
    throw new Error('INVALID_ML_RESPONSE');
  }

  return mlResult.data;
};

router.get('/progress-status', async (req, res) => {
  const userId = req.user.userId; // set by auth middleware; never from request

  let conn;
  try {
    conn = await getConnection();

    const { features, roadmapCount, hasPlannedData, totalTasks, totalMilestones } = await calculateFeatures(userId, conn);

    // Insufficient data: no active roadmaps at all. All features would be
    // fabricated zeros, so we return an explicit insufficient-data response
    // instead of classifying with meaningless values.
    if (roadmapCount === 0) {
      return res.json({
        success: true,
        userId,
        roadmapsAnalyzed: 0,
        insufficientData: true,
        insufficientDataReason: 'no_active_roadmaps',
        features: {
          task_completion_pct:    0,
          weekly_completion_rate: 0,
          overdue_tasks:          0,
          streak_count:           0,
          milestone_completion_pct: 0,
          progress_vs_planned:    null,
        },
        message: 'No active roadmaps found. Add an interest to get a progress classification.',
      });
    }

    // Build the ML payload. progress_vs_planned may be null when there is no
    // planned progress data; the Python API requires all six features, so we
    // send 0 (a value within the model's training range) while reporting null
    // transparently in the response features below.
    const mlPayload = { ...features };
    if (mlPayload.progress_vs_planned === null) {
      mlPayload.progress_vs_planned = 0;
    }

    let prediction;
    try {
      prediction = await getMlPrediction(mlPayload);
    } catch (mlErr) {
      const msg = mlErr.message;
      if (msg.includes('timed out')) {
        return res.status(503).json({
          success: false,
          message: 'ML prediction request timed out',
        });
      }
      if (msg === 'INVALID_ML_RESPONSE') {
        return res.status(502).json({
          success: false,
          message: 'Invalid response from ML prediction service',
        });
      }
      // Connection refused / network error
      return res.status(503).json({
        success: false,
        message: 'ML prediction service unavailable',
      });
    }

    res.json({
      success: true,
      userId,
      roadmapsAnalyzed: roadmapCount,
      insufficientData: !hasPlannedData,
      insufficientDataReason: !hasPlannedData ? 'no_planned_progress_data' : null,
      features,
      prediction: {
        category: prediction.category,
        probabilities: prediction.probabilities || {},
      },
      explanation: prediction.explanation || {},
    });
  } catch (err) {
    console.error('ML progress status error:', sanitizeClientMessage(err.message, 'Unexpected error'));
    res.status(500).json({ success: false, message: 'Could not compute progress status' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
