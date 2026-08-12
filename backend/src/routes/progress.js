const express  = require('express');
const oracledb = require('oracledb');
const auth     = require('../middleware/auth');
const { getConnection } = require('../db/oracle');
const { generateCelebration, generateWeeklyMessage } = require('../services/roadmapEngine');

const router = express.Router();
router.use(auth);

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
    const cursor   = summaryResult.outBinds.cur;
    const roadmaps = await cursor.getRows();
    await cursor.close();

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
    const logCursor = streakResult.outBinds.cur;
    const activityLog = await logCursor.getRows();
    await logCursor.close();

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
    const cursor = result.outBinds.cur;
    const tasks  = await cursor.getRows();
    await cursor.close();
    res.json({ success: true, tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not fetch tasks' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/progress/tasks/:roadmapId/week/:week ──────────
router.get('/tasks/:roadmapId/week/:week', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_weekly_tasks(
         p_roadmap_id  => :rid,
         p_week_number => :wk,
         p_cursor      => :cur
       ); END;`,
      {
        rid: parseInt(req.params.roadmapId),
        wk:  parseInt(req.params.week),
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    const tasks  = await cursor.getRows();
    await cursor.close();
    res.json({ success: true, tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not fetch weekly tasks' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/progress/task/:taskId/complete ───────────────
router.post('/task/:taskId/complete', async (req, res) => {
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
        tid:     parseInt(req.params.taskId),
        uid:     req.user.userId,
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
        message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
        streak:  { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        allDone: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      }
    );

    const { status, message, streak, allDone } = result.outBinds;

    if (status === 'ERROR') {
      return res.status(400).json({ success: false, message });
    }

    // Generate celebration message from Claude
    let celebrationMsg = '';
    try {
      celebrationMsg = generateCelebration({
        userName:    req.user.fullName,
        taskTitle:   req.body.taskTitle || 'your task',
        streak:      streak,
        isMilestone: false,
      });
    } catch (_) {
      celebrationMsg = `Amazing work, ${req.user.fullName}! Keep that streak going!`;
    }

    res.json({
      success:       true,
      status,
      streak,
      allWeekDone:   allDone === 1,
      celebration:   celebrationMsg,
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
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_PROGRESS.get_monthly_milestones(
         p_roadmap_id => :rid, p_cursor => :cur
       ); END;`,
      {
        rid: parseInt(req.params.roadmapId),
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor     = result.outBinds.cur;
    const milestones = await cursor.getRows();
    await cursor.close();
    res.json({ success: true, milestones });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not fetch milestones' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/progress/milestone/:id/achieve ────────────────
router.post('/milestone/:id/achieve', async (req, res) => {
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
        mid:     parseInt(req.params.id),
        uid:     req.user.userId,
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
        message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
      }
    );

    const { status, message } = result.outBinds;

    let celebrationMsg = message;
    if (status === 'SUCCESS') {
      try {
        celebrationMsg = generateCelebration({
          userName:    req.user.fullName,
          taskTitle:   req.body.milestoneTitle || 'a major milestone',
          streak:      0,
          isMilestone: true,
        });
      } catch (_) {}
    }

    res.json({ success: status !== 'ERROR', status, celebration: celebrationMsg });
  } catch (err) {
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
    const cursor   = result.outBinds.cur;
    const roadmaps = await cursor.getRows();
    await cursor.close();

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
    res.status(500).json({ success: false, message: 'Could not generate message' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
