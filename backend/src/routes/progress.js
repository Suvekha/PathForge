const express  = require('express');
const oracledb = require('oracledb');
const auth     = require('../middleware/auth');
const { getConnection } = require('../db/oracle');
const { generateCelebration, generateWeeklyMessage } = require('../services/roadmapEngine');
const { parsePositiveInt, sanitizeClientMessage } = require('../utils/validators');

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

// ── GET /api/progress/dashboard ─────────────────────────────
router.get('/dashboard', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();

    // Dashboard summary
    const summaryResult = await conn.execute(
      `BEGIN PKG_PROGRESS.get_dashboard_summary(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const roadmaps = await readCursorRows(summaryResult.outBinds.cur);

    // Streak
    const streakResult = await conn.execute(
      `BEGIN PKG_PROGRESS.get_streak(
         p_user_id    => :uid,
         p_streak     => :streak,
         p_total_done => :done,
         p_cursor     => :cur
       ); END;`,
      {
        uid:    req.user.userId,
        streak: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        done:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        cur:    { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const { streak, done } = streakResult.outBinds;
    const activityLog = await readCursorRows(streakResult.outBinds.cur);

    res.json({
      success: true,
      dashboard: {
        roadmaps,
        streak:     streak || 0,
        totalDone:  done   || 0,
        activityLog,
      },
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ success: false, message: 'Could not load dashboard' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/current-tasks ────────────────────────
router.get('/current-tasks', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_current_week_tasks(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const tasks = await readCursorRows(result.outBinds.cur);
    res.json({ success: true, tasks });
  } catch (err) {
    console.error('Current tasks error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch tasks' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/tasks/:roadmapId/week/:week ──────────
router.get('/tasks/:roadmapId/week/:week', async (req, res) => {
  const roadmapId = parsePositiveInt(req.params.roadmapId);
  const week      = parsePositiveInt(req.params.week);
  if (!roadmapId || !week) {
    return res.status(400).json({ success: false, message: 'Invalid roadmap ID or week number' });
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_weekly_tasks(
         p_roadmap_id  => :rid,
         p_user_id     => :uid,
         p_week_number => :wk,
         p_found       => :found,
         p_cursor      => :cur
       ); END;`,
      {
        rid:   roadmapId,
        uid:   req.user.userId,
        wk:    week,
        found: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        cur:   { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const tasks = await readCursorRows(result.outBinds.cur);
    if (!result.outBinds.found) {
      return res.status(404).json({ success: false, message: 'Roadmap not found' });
    }
    res.json({ success: true, tasks });
  } catch (err) {
    console.error('Get weekly tasks error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch weekly tasks' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/progress/task/:taskId/complete ───────────────
router.post('/task/:taskId/complete', async (req, res) => {
  const taskId = parsePositiveInt(req.params.taskId);
  if (!taskId) {
    return res.status(400).json({ success: false, message: 'Invalid task ID' });
  }

  const body = req.body || {};
  const taskTitle = typeof body.taskTitle === 'string' && body.taskTitle.trim()
    ? body.taskTitle.trim()
    : 'your task';

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.mark_task_complete(
         p_task_id   => :tid,
         p_user_id   => :uid,
         p_status    => :status,
         p_message   => :message,
         p_streak    => :streak,
         p_all_done  => :allDone
       ); END;`,
      {
        tid:     taskId,
        uid:     req.user.userId,
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
        message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
        streak:  { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        allDone: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      }
    );

    const { status, message, streak, allDone } = result.outBinds;

    if (status === 'ERROR') {
      return res.status(404).json({
        success: false,
        message: sanitizeClientMessage(message, 'Task not found'),
      });
    }

    if (status === 'ALREADY_DONE') {
      return res.json({
        success:     true,
        status,
        alreadyDone: true,
        streak,
        allWeekDone: false,
        celebration: sanitizeClientMessage(message, 'Task was already completed'),
      });
    }

    // Generate celebration message
    let celebrationMsg = '';
    try {
      celebrationMsg = generateCelebration({
        userName:    req.user.fullName,
        taskTitle,
        streak,
        isMilestone: false,
      });
    } catch (_) {
      celebrationMsg = `Amazing work, ${req.user.fullName}! Keep that streak going!`;
    }

    res.json({
      success:     true,
      status,
      streak,
      allWeekDone: allDone === 1,
      celebration: celebrationMsg,
    });
  } catch (err) {
    console.error('Complete task error:', err);
    res.status(500).json({ success: false, message: 'Could not complete task' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/milestones/:roadmapId ─────────────────
router.get('/milestones/:roadmapId', async (req, res) => {
  const roadmapId = parsePositiveInt(req.params.roadmapId);
  if (!roadmapId) {
    return res.status(400).json({ success: false, message: 'Invalid roadmap ID' });
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_monthly_milestones(
         p_roadmap_id => :rid,
         p_user_id    => :uid,
         p_found      => :found,
         p_cursor     => :cur
       ); END;`,
      {
        rid:   roadmapId,
        uid:   req.user.userId,
        found: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        cur:   { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const milestones = await readCursorRows(result.outBinds.cur);
    if (!result.outBinds.found) {
      return res.status(404).json({ success: false, message: 'Roadmap not found' });
    }
    res.json({ success: true, milestones });
  } catch (err) {
    console.error('Get milestones error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch milestones' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/progress/milestone/:id/achieve ────────────────
router.post('/milestone/:id/achieve', async (req, res) => {
  const milestoneId = parsePositiveInt(req.params.id);
  if (!milestoneId) {
    return res.status(400).json({ success: false, message: 'Invalid milestone ID' });
  }

  const body = req.body || {};
  const milestoneTitle = typeof body.milestoneTitle === 'string' && body.milestoneTitle.trim()
    ? body.milestoneTitle.trim()
    : 'a major milestone';

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.mark_milestone_achieved(
         p_milestone_id => :mid,
         p_user_id      => :uid,
         p_status       => :status,
         p_message      => :message
       ); END;`,
      {
        mid:     milestoneId,
        uid:     req.user.userId,
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
        message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
      }
    );

    const { status, message } = result.outBinds;

    if (status === 'ERROR') {
      return res.status(404).json({
        success: false,
        message: sanitizeClientMessage(message, 'Milestone not found'),
      });
    }

    let celebrationMsg = sanitizeClientMessage(message, 'Milestone already achieved');
    if (status === 'SUCCESS') {
      try {
        celebrationMsg = generateCelebration({
          userName:    req.user.fullName,
          taskTitle:   milestoneTitle,
          streak:      0,
          isMilestone: true,
        });
      } catch (_) {}
    }

    res.json({ success: status === 'SUCCESS', status, celebration: celebrationMsg });
  } catch (err) {
    console.error('Achieve milestone error:', err);
    res.status(500).json({ success: false, message: 'Could not achieve milestone' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/weekly-message ──────────────────────
router.get('/weekly-message', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_dashboard_summary(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const roadmaps = await readCursorRows(result.outBinds.cur);

    const weekSummaries = roadmaps.map(r => ({
      interestName: r.INTEREST_NAME,
      pendingTasks: r.PENDING_TASKS,
      doneTasks:    r.DONE_TASKS,
    }));

    const msg = generateWeeklyMessage({
      userName:     req.user.fullName,
      interests:    roadmaps.map(r => r.INTEREST_NAME),
      weekSummaries,
    });

    res.json({ success: true, message: msg });
  } catch (err) {
    console.error('Weekly message error:', err);
    res.status(500).json({ success: false, message: 'Could not generate message' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/history ───────────────────────────────
router.get('/history', async (req, res) => {
  const rawAction = req.query.actionType;
  const rawRoadmapId = req.query.roadmapId;
  const rawLimit = req.query.limit;

  let actionType = null;
  if (rawAction !== undefined && String(rawAction).trim() !== '') {
    const clean = String(rawAction).trim().toUpperCase();
    if (!/^[A-Z0-9_]{1,50}$/.test(clean)) {
      return res.status(400).json({ success: false, message: 'Invalid actionType filter' });
    }
    actionType = clean;
  }

  let roadmapId = null;
  if (rawRoadmapId !== undefined && String(rawRoadmapId).trim() !== '') {
    roadmapId = parsePositiveInt(rawRoadmapId);
    if (!roadmapId) {
      return res.status(400).json({ success: false, message: 'Invalid roadmapId filter' });
    }
  }

  let limit = 100;
  if (rawLimit !== undefined && String(rawLimit).trim() !== '') {
    const parsedLimit = parsePositiveInt(rawLimit);
    if (!parsedLimit || parsedLimit > 250) {
      return res.status(400).json({ success: false, message: 'limit must be between 1 and 250' });
    }
    limit = parsedLimit;
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_audit_history(
         p_user_id     => :uid,
         p_action_type => :actionType,
         p_roadmap_id  => :rid,
         p_limit       => :lim,
         p_cursor      => :cur
       ); END;`,
      {
        uid:        req.user.userId,
        actionType,
        rid:        roadmapId,
        lim:        limit,
        cur:        { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const logs = await readCursorRows(result.outBinds.cur);
    res.json({ success: true, logs });
  } catch (err) {
    console.error('Audit history error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch audit history' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/analytics ─────────────────────────────
router.get('/analytics', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();

    const analyticsRes = await conn.execute(
      `BEGIN PKG_PROGRESS.get_analytics_summary(
         p_user_id                   => :uid,
         p_summary_cursor            => :sumCur,
         p_weekly_trend_cursor       => :trendCur,
         p_roadmap_comparison_cursor => :compCur
       ); END;`,
      {
        uid:      req.user.userId,
        sumCur:   { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
        trendCur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
        compCur:  { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );

    const summaryRows           = await readCursorRows(analyticsRes.outBinds.sumCur);
    const weeklyTrend           = await readCursorRows(analyticsRes.outBinds.trendCur);
    const roadmapComparison     = await readCursorRows(analyticsRes.outBinds.compCur);

    const streakRes = await conn.execute(
      `BEGIN PKG_PROGRESS.get_streak(
         p_user_id    => :uid,
         p_streak     => :streak,
         p_total_done => :done,
         p_cursor     => :cur
       ); END;`,
      {
        uid:    req.user.userId,
        streak: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        done:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        cur:    { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    await readCursorRows(streakRes.outBinds.cur);

    const weeklyRptRes = await conn.execute(
      `BEGIN RPT_WEEKLY_SUMMARY(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const weeklySummary = await readCursorRows(weeklyRptRes.outBinds.cur);

    const overdueRes = await conn.execute(
      `BEGIN RPT_OVERDUE_TASKS(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const overdueTasks = await readCursorRows(overdueRes.outBinds.cur);

    res.json({
      success: true,
      analytics: {
        summary:           summaryRows[0] || {},
        weeklyTrend:       weeklyTrend.reverse(),
        roadmapComparison,
        weeklySummary,
        overdueTasks,
        streak:            streakRes.outBinds.streak || 0,
        totalDone:         streakRes.outBinds.done || 0,
      },
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ success: false, message: 'Could not load progress analytics' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
