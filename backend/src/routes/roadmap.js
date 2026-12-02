const express  = require('express');
const oracledb = require('oracledb');
const auth     = require('../middleware/auth');
const { getConnection, withTransaction } = require('../db/oracle');
const { generateRoadmap } = require('../services/roadmapEngine');
const {
  parsePositiveInt,
  validateRoadmapInput,
  sanitizeClientMessage,
} = require('../utils/validators');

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

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const persistRoadmapChildren = async (conn, { roadmapId, userId, roadmapData }) => {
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
           p_task_id     => :tid,
           p_commit      => :commit
         ); END;`,
        {
          rmId:   roadmapId,
          uid:    userId,
          wk:     week.weekNumber,
          title:  task.title.substring(0, 295),
          desc:   (task.description || '').substring(0, 995),
          hrs:    task.estimatedHours || 1,
          due:    weekDueDate,
          ord:    task.taskOrder || 1,
          tid:    { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          commit: 0,
        }
      );
    }
  }

  for (const milestone of roadmapData.monthlyMilestones) {
    await conn.execute(
      `BEGIN PKG_PROGRESS.insert_milestone(
         p_roadmap_id   => :rmId,
         p_user_id      => :uid,
         p_month_number => :mo,
         p_title        => :title,
         p_description  => :desc,
         p_order        => :ord,
         p_milestone_id => :mid,
         p_commit       => :commit
       ); END;`,
      {
        rmId:   roadmapId,
        uid:    userId,
        mo:     milestone.monthNumber,
        title:  milestone.title.substring(0, 295),
        desc:   (milestone.description || '').substring(0, 995),
        ord:    1,
        mid:    { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        commit: 0,
      }
    );
  }
};

// ── POST /api/roadmap/interest ─────────────────────────────
// Save interest + trigger roadmap generation atomically
router.post('/interest', async (req, res) => {
  const validation = validateRoadmapInput(req.body);
  if (!validation.valid) {
    return res.status(400).json({ success: false, message: validation.message });
  }

  const { interestName, skillLevel, targetWeeks, depthAnswers } = validation.value;
  const userId = req.user.userId;

  try {
    const roadmapData = generateRoadmap({
      interestName,
      skillLevel,
      targetWeeks,
      depthAnswers,
    });

    const { rmId, intId } = await withTransaction(async (conn) => {
      // 1. Save interest to DB (no internal commit)
      const intResult = await conn.execute(
        `BEGIN PKG_ROADMAP.save_interest(
           p_user_id       => :userId,
           p_interest_name => :name,
           p_skill_level   => :level,
           p_target_weeks  => :weeks,
           p_depth_answers => :answers,
           p_interest_id   => :intId,
           p_status        => :status,
           p_message       => :message,
           p_commit        => :commit
         ); END;`,
        {
          userId,
          name:    interestName,
          level:   skillLevel,
          weeks:   targetWeeks,
          answers: JSON.stringify(depthAnswers),
          intId:   { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
          message: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 200 },
          commit:  0,
        }
      );

      const { intId: savedIntId, status, message } = intResult.outBinds;
      if (status !== 'SUCCESS' || !savedIntId) {
        throw createHttpError(400, sanitizeClientMessage(message, 'Could not save interest'));
      }

      // 2. Save roadmap to DB (no internal commit)
      const rmResult = await conn.execute(
        `BEGIN PKG_ROADMAP.create_roadmap(
           p_interest_id  => :intId,
           p_user_id      => :userId,
           p_roadmap_json => :json,
           p_ai_summary   => :summary,
           p_total_weeks  => :weeks,
           p_roadmap_id   => :rmId,
           p_status       => :status,
           p_commit       => :commit
         ); END;`,
        {
          intId:   savedIntId,
          userId,
          json:    JSON.stringify(roadmapData),
          summary: roadmapData.summary.substring(0, 490),
          weeks:   roadmapData.totalWeeks,
          rmId:    { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 20 },
          commit:  0,
        }
      );

      const { rmId: savedRmId, status: rmStatus } = rmResult.outBinds;
      if (rmStatus !== 'SUCCESS' || !savedRmId) {
        throw new Error('Failed to create roadmap record');
      }

      // 3 & 4. Insert weekly tasks and monthly milestones (no internal commit)
      await persistRoadmapChildren(conn, { roadmapId: savedRmId, userId, roadmapData });

      return { rmId: savedRmId, intId: savedIntId };
    });

    res.status(201).json({
      success:    true,
      message:    'Roadmap generated successfully',
      roadmapId:  rmId,
      interestId: intId,
      roadmap:    roadmapData,
    });

  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('Roadmap generation error:', err);
    res.status(500).json({ success: false, message: 'Failed to generate roadmap' });
  }
});

// ── POST /api/roadmap/interest/:interestId/regenerate ───────
router.post('/interest/:interestId/regenerate', async (req, res) => {
  const interestId = parsePositiveInt(req.params.interestId);
  if (!interestId) {
    return res.status(400).json({ success: false, message: 'Invalid interest ID' });
  }

  const userId = req.user.userId;
  const body = req.body || {};

  try {
    const result = await withTransaction(async (conn) => {
      // 1. Verify ownership and fetch existing interest defaults
      const intCursorResult = await conn.execute(
        `BEGIN PKG_ROADMAP.get_interest_by_id(
           p_interest_id => :iid,
           p_user_id     => :uid,
           p_cursor      => :cur
         ); END;`,
        {
          iid: interestId,
          uid: userId,
          cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
        }
      );
      const rows = await readCursorRows(intCursorResult.outBinds.cur);
      if (!rows.length) {
        throw createHttpError(404, 'Interest not found');
      }

      const existing = rows[0];
      if (existing.IS_ACTIVE === 0) {
        throw createHttpError(409, 'Cannot regenerate a deactivated interest');
      }

      let storedAnswers = {};
      if (typeof existing.DEPTH_ANSWERS === 'string' && existing.DEPTH_ANSWERS.trim()) {
        try {
          storedAnswers = JSON.parse(existing.DEPTH_ANSWERS);
        } catch (_) {
          storedAnswers = {};
        }
      } else if (existing.DEPTH_ANSWERS && typeof existing.DEPTH_ANSWERS === 'object') {
        storedAnswers = existing.DEPTH_ANSWERS;
      }

      const mergedInput = {
        interestName: existing.INTEREST_NAME,
        skillLevel:   body.skillLevel !== undefined ? body.skillLevel : existing.SKILL_LEVEL,
        targetWeeks:  body.targetWeeks !== undefined ? body.targetWeeks : existing.TARGET_WEEKS,
        depthAnswers: body.depthAnswers !== undefined ? body.depthAnswers : storedAnswers,
      };

      const validation = validateRoadmapInput(mergedInput);
      if (!validation.valid) {
        throw createHttpError(400, validation.message);
      }

      const { interestName, skillLevel, targetWeeks, depthAnswers } = validation.value;

      // 2. Generate fresh roadmap
      const roadmapData = generateRoadmap({
        interestName,
        skillLevel,
        targetWeeks,
        depthAnswers,
      });

      // 3. Pause active roadmap(s) and create replacement atomically
      const rmResult = await conn.execute(
        `BEGIN PKG_ROADMAP.regenerate_interest(
           p_interest_id   => :iid,
           p_user_id       => :uid,
           p_roadmap_json  => :json,
           p_ai_summary    => :summary,
           p_total_weeks   => :weeks,
           p_roadmap_id    => :rmId,
           p_status        => :status,
           p_skill_level   => :level,
           p_depth_answers => :answers,
           p_commit        => :commit
         ); END;`,
        {
          iid:     interestId,
          uid:     userId,
          json:    JSON.stringify(roadmapData),
          summary: roadmapData.summary.substring(0, 490),
          weeks:   roadmapData.totalWeeks,
          rmId:    { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          status:  { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
          level:   skillLevel,
          answers: JSON.stringify(depthAnswers),
          commit:  0,
        }
      );

      const { rmId: newRmId, status } = rmResult.outBinds;
      if (status === 'NOT_FOUND') {
        throw createHttpError(404, 'Interest not found');
      }
      if (status === 'INACTIVE') {
        throw createHttpError(409, 'Cannot regenerate a deactivated interest');
      }
      if (status === 'INVALID_LEVEL') {
        throw createHttpError(400, 'Skill level must be beginner, intermediate, or advanced');
      }
      if (status !== 'SUCCESS' || !newRmId) {
        throw new Error('Failed to regenerate roadmap');
      }

      // 4. Insert new weekly tasks and monthly milestones (no internal commit)
      await persistRoadmapChildren(conn, { roadmapId: newRmId, userId, roadmapData });

      return { roadmapId: newRmId, roadmapData };
    });

    res.json({
      success:    true,
      message:    'Roadmap regenerated successfully',
      roadmapId:  result.roadmapId,
      interestId,
      roadmap:    result.roadmapData,
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('Roadmap regeneration error:', err);
    res.status(500).json({ success: false, message: 'Failed to regenerate roadmap' });
  }
});

// ── POST /api/roadmap/interest/:interestId/deactivate ───────
const handleDeactivateInterest = async (req, res) => {
  const interestId = parsePositiveInt(req.params.interestId);
  if (!interestId) {
    return res.status(400).json({ success: false, message: 'Invalid interest ID' });
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.deactivate_interest(
         p_interest_id => :iid,
         p_user_id     => :uid,
         p_status      => :status
       ); END;`,
      {
        iid:    interestId,
        uid:    req.user.userId,
        status: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
      }
    );

    const { status } = result.outBinds;
    if (status === 'NOT_FOUND') {
      return res.status(404).json({ success: false, message: 'Interest not found' });
    }
    if (status === 'ALREADY_DEACTIVATED') {
      return res.status(409).json({ success: false, message: 'Interest is already deactivated' });
    }
    if (status !== 'SUCCESS') {
      return res.status(400).json({
        success: false,
        message: sanitizeClientMessage(status, 'Could not deactivate interest'),
      });
    }

    res.json({
      success: true,
      message: 'Interest deactivated successfully',
      interestId,
    });
  } catch (err) {
    console.error('Deactivate interest error:', err);
    res.status(500).json({ success: false, message: 'Could not deactivate interest' });
  } finally {
    if (conn) await conn.close();
  }
};

router.post('/interest/:interestId/deactivate', handleDeactivateInterest);
router.delete('/interest/:interestId', handleDeactivateInterest);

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
    let rows = [];
    if (cursor) {
      try {
        rows = await cursor.getRows();
      } finally {
        await cursor.close();
      }
    }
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
    const rows = await readCursorRows(result.outBinds.cur);
    res.json({ success: true, interests: rows });
  } catch (err) {
    console.error('Get interests error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch interests' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/roadmap/history ────────────────────────────────
router.get('/history', async (req, res) => {
  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.get_roadmap_history(p_user_id => :uid, p_cursor => :cur); END;`,
      {
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const history = await readCursorRows(result.outBinds.cur);
    res.json({ success: true, history });
  } catch (err) {
    console.error('Get roadmap history error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch roadmap history' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── GET /api/roadmap/:id ────────────────────────────────────
router.get('/:id', async (req, res) => {
  const roadmapId = parsePositiveInt(req.params.id);
  if (!roadmapId) {
    return res.status(400).json({ success: false, message: 'Invalid roadmap ID' });
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.get_roadmap(
         p_roadmap_id => :rid, p_user_id => :uid, p_cursor => :cur
       ); END;`,
      {
        rid: roadmapId,
        uid: req.user.userId,
        cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR },
      }
    );
    const cursor = result.outBinds.cur;
    let rows = [];
    if (cursor) {
      try {
        rows = await cursor.getRows();
      } finally {
        await cursor.close();
      }
    }
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Roadmap not found' });
    }

    const roadmap = { ...rows[0] };
    if (typeof roadmap.ROADMAP_JSON === 'string') {
      try {
        roadmap.ROADMAP_DATA = JSON.parse(roadmap.ROADMAP_JSON);
      } catch (parseErr) {
        console.error('Failed to parse ROADMAP_JSON for roadmap', roadmapId, parseErr);
        roadmap.ROADMAP_DATA = null;
      }
    } else {
      roadmap.ROADMAP_DATA = roadmap.ROADMAP_JSON ?? null;
    }

    res.json({ success: true, roadmap });
  } catch (err) {
    console.error('Get roadmap error:', err);
    res.status(500).json({ success: false, message: 'Could not fetch roadmap' });
  } finally {
    if (conn) await conn.close();
  }
});

// ── POST /api/roadmap/:id/advance-week ─────────────────────
router.post('/:id/advance-week', async (req, res) => {
  const roadmapId = parsePositiveInt(req.params.id);
  if (!roadmapId) {
    return res.status(400).json({ success: false, message: 'Invalid roadmap ID' });
  }

  let conn;
  try {
    conn = await getConnection();
    const result = await conn.execute(
      `BEGIN PKG_ROADMAP.advance_week(
         p_roadmap_id => :rid, p_user_id => :uid, p_status => :status
       ); END;`,
      {
        rid:    roadmapId,
        uid:    req.user.userId,
        status: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
      }
    );
    const { status } = result.outBinds;
    if (status === 'NOT_FOUND') {
      return res.status(404).json({ success: false, message: 'Roadmap not found' });
    }
    if (status === 'PAUSED') {
      return res.status(409).json({ success: false, message: 'Cannot advance a paused roadmap' });
    }
    if (status === 'ALREADY_COMPLETED') {
      return res.status(409).json({ success: false, message: 'Roadmap is already completed' });
    }
    if (status !== 'ADVANCED' && status !== 'COMPLETED') {
      return res.status(400).json({
        success: false,
        message: sanitizeClientMessage(status, 'Could not advance week'),
      });
    }
    res.json({ success: true, status });
  } catch (err) {
    console.error('Advance week error:', err);
    res.status(500).json({ success: false, message: 'Could not advance week' });
  } finally {
    if (conn) await conn.close();
  }
});

module.exports = router;
