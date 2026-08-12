const express  = require('express');
const oracledb = require('oracledb');
const auth     = require('../middleware/auth');
const { getConnection } = require('../db/oracle');
const { generateRoadmap } = require('../services/roadmapEngine');

const router = express.Router();
router.use(auth);

// ── POST /api/roadmap/interest ─────────────────────────────
// Save interest + trigger AI roadmap generation
router.post('/interest', async (req, res) => {
  const { interestName, skillLevel, targetWeeks, depthAnswers } = req.body;
  const userId = req.user.userId;

  if (!interestName || !skillLevel || !targetWeeks) {
    return res.status(400).json({ success: false, message: 'Missing required fields' });
  }

  let conn;
  try {
    conn = await getConnection();

    // 1. Save interest to DB
    const intResult = await conn.execute(
      `BEGIN PKG_ROADMAP.save_interest(
         p_user_id       => :userId,
         p_interest_name => :name,
         p_skill_level   => :level,
         p_target_weeks  => :weeks,
         p_depth_answers => :answers,
         p_interest_id   => :intId,
         p_status        => :status,
         p_message       => :message
       ); END;`,
      {
        userId:  userId,
        name:    interestName,
        level:   skillLevel,
        weeks:   targetWeeks,
        answers: JSON.stringify(depthAnswers || {}),
        intId:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
        message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
      }
    );

    const { intId, status, message } = intResult.outBinds;
    if (status !== 'SUCCESS') {
      return res.status(400).json({ success: false, message });
    }

    // 2. Generate roadmap via rule-based engine
    const roadmapData = generateRoadmap({
      interestName, skillLevel, targetWeeks,
      depthAnswers,
    });

    // 3. Save roadmap to DB
    const rmResult = await conn.execute(
      `BEGIN PKG_ROADMAP.create_roadmap(
         p_interest_id  => :intId,
         p_user_id      => :userId,
         p_roadmap_json => :json,
         p_ai_summary   => :summary,
         p_total_weeks  => :weeks,
         p_roadmap_id   => :rmId,
         p_status       => :status
       ); END;`,
      {
        intId:   intId,
        userId:  userId,
        json:    JSON.stringify(roadmapData),
        summary: roadmapData.summary.substring(0, 490),
        weeks:   roadmapData.totalWeeks,
        rmId:    { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
      }
    );

    const { rmId } = rmResult.outBinds;

    // 4. Insert weekly tasks
    const startDate = new Date();
    for (const week of roadmapData.weeklyTasks) {
      const weekDueDate = new Date(startDate);
      weekDueDate.setDate(weekDueDate.getDate() + (week.weekNumber * 7));

      for (const task of week.tasks) {
        await conn.execute(
          `BEGIN PKG_PROGRESS.insert_task(
             p_roadmap_id  => :rmId,
             p_user_id     => :uid,
             p_week_number => :wk,
             p_title       => :title,
             p_description => :desc,
             p_est_hours   => :hrs,
             p_due_date    => :due,
             p_task_order  => :ord,
             p_task_id     => :tid
           ); END;`,
          {
            rmId:  rmId,
            uid:   userId,
            wk:    week.weekNumber,
            title: task.title.substring(0, 295),
            desc:  (task.description || '').substring(0, 995),
            hrs:   task.estimatedHours || 1,
            due:   weekDueDate,
            ord:   task.taskOrder || 1,
            tid:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          }
        );
      }
    }

    // 5. Insert monthly milestones
    for (const milestone of roadmapData.monthlyMilestones) {
      await conn.execute(
        `BEGIN PKG_PROGRESS.insert_milestone(
           p_roadmap_id   => :rmId,
           p_user_id      => :uid,
           p_month_number => :mo,
           p_title        => :title,
           p_description  => :desc,
           p_order        => :ord,
           p_milestone_id => :mid
         ); END;`,
        {
          rmId:  rmId,
          uid:   userId,
          mo:    milestone.monthNumber,
          title: milestone.title.substring(0, 295),
          desc:  (milestone.description || '').substring(0, 995),
          ord:   1,
          mid:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        }
      );
    }

    res.status(201).json({
      success:    true,
      message:    'Roadmap generated successfully',
      roadmapId:  rmId,
      interestId: intId,
      roadmap:    roadmapData,
    });

  } catch (err) {
    console.error('Roadmap generation error:', err);
    res.status(500).json({ success: false, message: 'Failed to generate roadmap' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/roadmap/all ────────────────────────────────────
router.get('/all', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.get_all_roadmaps(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    const rows   = await cursor.getRows();
    await cursor.close();
    res.json({ success: true, roadmaps: rows });
  } catch (err) {
    console.error('Get all roadmaps error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch roadmaps' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/roadmap/interests ──────────────────────────────
router.get('/interests', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.get_user_interests(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    const rows   = await cursor.getRows();
    await cursor.close();
    res.json({ success: true, interests: rows });
  } catch (err) {
    console.error('Get interests error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch interests' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/roadmap/:id ────────────────────────────────────
router.get('/:id', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.get_roadmap(
         p_roadmap_id => :rid, p_user_id => :uid, p_cursor => :cur
       ); END;`,
      {
        rid: parseInt(req.params.id),
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    const rows   = await cursor.getRows();
    await cursor.close();
    if (!rows.length) return res.status(404).json({ success: false, message: 'Roadmap not found' });
    res.json({ success: true, roadmap: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not fetch roadmap' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/roadmap/:id/advance-week ─────────────────────
router.post('/:id/advance-week', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.advance_week(
         p_roadmap_id => :rid, p_user_id => :uid, p_status => :status
       ); END;`,
      {
        rid:    parseInt(req.params.id),
        uid:    req.user.userId,
        status: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
      }
    );
    const { status } = result.outBinds;
    res.json({ success: true, status });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not advance week' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
