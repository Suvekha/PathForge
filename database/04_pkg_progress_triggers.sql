-- ============================================================
-- PATHFORGE: PERSONALIZED ROADMAP TRACKER
-- File 04: PKG_PROGRESS + Triggers + Reporting Procedures
-- Run AFTER 03_pkg_roadmap.sql
-- ============================================================

-- ── PACKAGE SPECIFICATION ───────────────────────────────────
CREATE OR REPLACE PACKAGE PKG_PROGRESS AS

    PROCEDURE mark_task_complete(
        p_task_id  IN  NUMBER,
        p_user_id  IN  NUMBER,
        p_status   OUT VARCHAR2,
        p_message  OUT VARCHAR2,
        p_streak   OUT NUMBER,
        p_all_done OUT NUMBER
    );

    PROCEDURE mark_milestone_achieved(
        p_milestone_id IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_status       OUT VARCHAR2,
        p_message      OUT VARCHAR2
    );

    PROCEDURE get_weekly_tasks(
        p_roadmap_id  IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_week_number IN  NUMBER,
        p_found       OUT NUMBER,
        p_cursor      OUT SYS_REFCURSOR
    );

    PROCEDURE get_current_week_tasks(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE get_monthly_milestones(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_found      OUT NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    );

    PROCEDURE get_streak(
        p_user_id    IN  NUMBER,
        p_streak     OUT NUMBER,
        p_total_done OUT NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    );

    PROCEDURE insert_task(
        p_roadmap_id  IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_week_number IN  NUMBER,
        p_title       IN  VARCHAR2,
        p_description IN  VARCHAR2,
        p_est_hours   IN  NUMBER,
        p_due_date    IN  DATE,
        p_task_order  IN  NUMBER,
        p_task_id     OUT NUMBER,
        p_commit      IN  NUMBER DEFAULT 1
    );

    PROCEDURE insert_milestone(
        p_roadmap_id   IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_month_number IN  NUMBER,
        p_title        IN  VARCHAR2,
        p_description  IN  VARCHAR2,
        p_order        IN  NUMBER,
        p_milestone_id OUT NUMBER,
        p_commit       IN  NUMBER DEFAULT 1
    );

    PROCEDURE get_dashboard_summary(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE get_audit_history(
        p_user_id     IN  NUMBER,
        p_action_type IN  VARCHAR2 DEFAULT NULL,
        p_roadmap_id  IN  NUMBER   DEFAULT NULL,
        p_limit       IN  NUMBER   DEFAULT 100,
        p_cursor      OUT SYS_REFCURSOR
    );

    PROCEDURE get_analytics_summary(
        p_user_id                    IN  NUMBER,
        p_summary_cursor             OUT SYS_REFCURSOR,
        p_weekly_trend_cursor        OUT SYS_REFCURSOR,
        p_roadmap_comparison_cursor  OUT SYS_REFCURSOR
    );

END PKG_PROGRESS;
/

-- ── PACKAGE BODY ─────────────────────────────────────────────
CREATE OR REPLACE PACKAGE BODY PKG_PROGRESS AS

    -- ── mark_task_complete ────────────────────────────────────
    PROCEDURE mark_task_complete(
        p_task_id  IN  NUMBER,
        p_user_id  IN  NUMBER,
        p_status   OUT VARCHAR2,
        p_message  OUT VARCHAR2,
        p_streak   OUT NUMBER,
        p_all_done OUT NUMBER
    ) AS
        v_roadmap_id   NUMBER;
        v_week_number  NUMBER;
        v_already_done NUMBER;
        v_pending      NUMBER;
        v_streak       NUMBER;
    BEGIN
        -- Fetch task details and ownership check (lock row to prevent duplicate concurrent completion)
        SELECT roadmap_id, week_number, is_completed
        INTO   v_roadmap_id, v_week_number, v_already_done
        FROM   WEEKLY_TASKS
        WHERE  task_id  = p_task_id
        AND    user_id  = p_user_id
        FOR UPDATE;

        -- Already completed?
        IF v_already_done = 1 THEN
            SELECT streak_count INTO p_streak
            FROM   USERS WHERE user_id = p_user_id;
            p_status   := 'ALREADY_DONE';
            p_message  := 'Task was already completed';
            p_all_done := 0;
            RETURN;
        END IF;

        -- Mark done (trigger TRG_TASK_COMPLETE fires here)
        UPDATE WEEKLY_TASKS
        SET    is_completed = 1,
               completed_at = SYSTIMESTAMP
        WHERE  task_id = p_task_id;

        -- Increment task counter (streak updated by trigger)
        UPDATE USERS
        SET    total_tasks_done = total_tasks_done + 1
        WHERE  user_id = p_user_id;

        -- Fetch updated streak
        SELECT streak_count INTO v_streak
        FROM   USERS WHERE user_id = p_user_id;
        p_streak := v_streak;

        -- Count remaining tasks in this week
        SELECT COUNT(*) INTO v_pending
        FROM   WEEKLY_TASKS
        WHERE  roadmap_id   = v_roadmap_id
        AND    week_number  = v_week_number
        AND    is_completed = 0;

        p_all_done := CASE WHEN v_pending = 0 THEN 1 ELSE 0 END;

        COMMIT;
        p_status  := 'SUCCESS';
        p_message := 'Task marked complete';

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_streak   := 0;
            p_all_done := 0;
            p_status   := 'ERROR';
            p_message  := 'Task not found or does not belong to user';
        WHEN OTHERS THEN
            ROLLBACK;
            p_streak   := 0;
            p_all_done := 0;
            RAISE;
    END mark_task_complete;

    -- ── mark_milestone_achieved ───────────────────────────────
    PROCEDURE mark_milestone_achieved(
        p_milestone_id IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_status       OUT VARCHAR2,
        p_message      OUT VARCHAR2
    ) AS
        v_already NUMBER;
    BEGIN
        SELECT is_achieved INTO v_already
        FROM   MONTHLY_MILESTONES
        WHERE  milestone_id = p_milestone_id
        AND    user_id      = p_user_id
        FOR UPDATE;

        IF v_already = 1 THEN
            p_status  := 'ALREADY_DONE';
            p_message := 'Milestone already achieved';
            RETURN;
        END IF;

        -- Update (trigger TRG_MILESTONE_ACHIEVED fires here)
        UPDATE MONTHLY_MILESTONES
        SET    is_achieved = 1,
               achieved_at = SYSTIMESTAMP
        WHERE  milestone_id = p_milestone_id;

        COMMIT;
        p_status  := 'SUCCESS';
        p_message := 'Milestone achieved! Congratulations!';

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_status  := 'ERROR';
            p_message := 'Milestone not found';
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END mark_milestone_achieved;

    -- ── get_weekly_tasks ──────────────────────────────────────
    PROCEDURE get_weekly_tasks(
        p_roadmap_id  IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_week_number IN  NUMBER,
        p_found       OUT NUMBER,
        p_cursor      OUT SYS_REFCURSOR
    ) AS
    BEGIN
        SELECT COUNT(*)
        INTO   p_found
        FROM   ROADMAPS
        WHERE  roadmap_id = p_roadmap_id
        AND    user_id    = p_user_id;

        OPEN p_cursor FOR
            SELECT wt.task_id,
                   wt.week_number,
                   wt.task_title,
                   wt.task_description,
                   wt.estimated_hours,
                   wt.is_completed,
                   wt.completed_at,
                   wt.due_date,
                   wt.task_order
            FROM   WEEKLY_TASKS wt
            JOIN   ROADMAPS r
                   ON r.roadmap_id = wt.roadmap_id
            WHERE  wt.roadmap_id  = p_roadmap_id
            AND    r.user_id      = p_user_id
            AND    wt.week_number = p_week_number
            ORDER  BY wt.task_order, wt.task_id;
    END get_weekly_tasks;

    -- ── get_current_week_tasks ────────────────────────────────
    PROCEDURE get_current_week_tasks(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT wt.task_id,
                   wt.roadmap_id,
                   ui.interest_name,
                   wt.week_number,
                   wt.task_title,
                   wt.task_description,
                   wt.estimated_hours,
                   wt.is_completed,
                   wt.completed_at,
                   wt.due_date,
                   wt.task_order
            FROM   WEEKLY_TASKS wt
            JOIN   ROADMAPS r
                   ON r.roadmap_id = wt.roadmap_id
                   AND r.status    = 'active'
            JOIN   USER_INTERESTS ui
                   ON ui.interest_id = r.interest_id
            WHERE  wt.user_id     = p_user_id
            AND    wt.week_number = r.current_week
            ORDER  BY ui.interest_name, wt.task_order;
    END get_current_week_tasks;

    -- ── get_monthly_milestones ────────────────────────────────
    PROCEDURE get_monthly_milestones(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_found      OUT NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    ) AS
    BEGIN
        SELECT COUNT(*)
        INTO   p_found
        FROM   ROADMAPS
        WHERE  roadmap_id = p_roadmap_id
        AND    user_id    = p_user_id;

        OPEN p_cursor FOR
            SELECT mm.milestone_id,
                   mm.month_number,
                   mm.milestone_title,
                   mm.milestone_desc,
                   mm.is_achieved,
                   mm.achieved_at,
                   mm.milestone_order
            FROM   MONTHLY_MILESTONES mm
            JOIN   ROADMAPS r
                   ON r.roadmap_id = mm.roadmap_id
            WHERE  mm.roadmap_id = p_roadmap_id
            AND    r.user_id     = p_user_id
            ORDER  BY mm.month_number, mm.milestone_order;
    END get_monthly_milestones;

    -- ── get_streak ────────────────────────────────────────────
    PROCEDURE get_streak(
        p_user_id    IN  NUMBER,
        p_streak     OUT NUMBER,
        p_total_done OUT NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    ) AS
        v_stored_streak NUMBER;
        v_last_day      DATE;
    BEGIN
        SELECT streak_count, total_tasks_done
        INTO   v_stored_streak, p_total_done
        FROM   USERS
        WHERE  user_id = p_user_id;

        -- Reflect missed learning days: streak stays active only if a task was completed today or yesterday
        SELECT MAX(TRUNC(logged_at))
        INTO   v_last_day
        FROM   PROGRESS_LOG
        WHERE  user_id     = p_user_id
        AND    action_type = 'TASK_COMPLETE';

        IF v_last_day IS NULL OR v_last_day < TRUNC(SYSDATE) - 1 THEN
            p_streak := 0;
        ELSE
            p_streak := NVL(v_stored_streak, 0);
        END IF;

        OPEN p_cursor FOR
            SELECT log_id,
                   roadmap_id,
                   action_type,
                   reference_id,
                   old_value,
                   new_value,
                   log_message,
                   logged_at
            FROM   PROGRESS_LOG
            WHERE  user_id = p_user_id
            ORDER  BY logged_at DESC, log_id DESC
            FETCH  FIRST 50 ROWS ONLY;

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_streak     := 0;
            p_total_done := 0;
            OPEN p_cursor FOR
                SELECT log_id,
                       roadmap_id,
                       action_type,
                       reference_id,
                       old_value,
                       new_value,
                       log_message,
                       logged_at
                FROM   PROGRESS_LOG
                WHERE  1 = 0;
    END get_streak;

    -- ── insert_task ───────────────────────────────────────────
    PROCEDURE insert_task(
        p_roadmap_id  IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_week_number IN  NUMBER,
        p_title       IN  VARCHAR2,
        p_description IN  VARCHAR2,
        p_est_hours   IN  NUMBER,
        p_due_date    IN  DATE,
        p_task_order  IN  NUMBER,
        p_task_id     OUT NUMBER,
        p_commit      IN  NUMBER DEFAULT 1
    ) AS
        v_tid NUMBER;
    BEGIN
        INSERT INTO WEEKLY_TASKS
            (roadmap_id, user_id, week_number,
             task_title, task_description,
             estimated_hours, due_date, task_order)
        VALUES
            (p_roadmap_id, p_user_id, p_week_number,
             SUBSTR(p_title, 1, 295),
             SUBSTR(p_description, 1, 995),
             p_est_hours, p_due_date, p_task_order)
        RETURNING task_id INTO v_tid;

        p_task_id := v_tid;
        IF p_commit = 1 THEN
            COMMIT;
        END IF;

    EXCEPTION
        WHEN OTHERS THEN
            IF p_commit = 1 THEN
                ROLLBACK;
            END IF;
            p_task_id := NULL;
            RAISE;
    END insert_task;

    -- ── insert_milestone ──────────────────────────────────────
    PROCEDURE insert_milestone(
        p_roadmap_id   IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_month_number IN  NUMBER,
        p_title        IN  VARCHAR2,
        p_description  IN  VARCHAR2,
        p_order        IN  NUMBER,
        p_milestone_id OUT NUMBER,
        p_commit       IN  NUMBER DEFAULT 1
    ) AS
        v_mid NUMBER;
    BEGIN
        INSERT INTO MONTHLY_MILESTONES
            (roadmap_id, user_id, month_number,
             milestone_title, milestone_desc, milestone_order)
        VALUES
            (p_roadmap_id, p_user_id, p_month_number,
             SUBSTR(p_title, 1, 295),
             SUBSTR(p_description, 1, 995),
             p_order)
        RETURNING milestone_id INTO v_mid;

        p_milestone_id := v_mid;
        IF p_commit = 1 THEN
            COMMIT;
        END IF;

    EXCEPTION
        WHEN OTHERS THEN
            IF p_commit = 1 THEN
                ROLLBACK;
            END IF;
            p_milestone_id := NULL;
            RAISE;
    END insert_milestone;

    -- ── get_dashboard_summary ─────────────────────────────────
    PROCEDURE get_dashboard_summary(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT r.roadmap_id,
                   r.interest_id,
                   ui.interest_name,
                   ui.skill_level,
                   ui.target_weeks,
                   ui.depth_answers,
                   r.ai_summary,
                   r.current_week,
                   r.total_weeks,
                   r.status,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   WEEKLY_TASKS wt
                       WHERE  wt.roadmap_id = r.roadmap_id
                   ), 0)                                                       AS progress_pct,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.week_number  = r.current_week
                    AND    wt.is_completed = 0)                                 AS pending_tasks,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.week_number  = r.current_week
                    AND    wt.is_completed = 1)                                 AS done_tasks,
                   (SELECT COUNT(*)
                    FROM   MONTHLY_MILESTONES mm
                    WHERE  mm.roadmap_id = r.roadmap_id
                    AND    mm.is_achieved = 0)                                  AS pending_milestones
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.user_id = p_user_id
            AND    r.status  = 'active'
            ORDER  BY r.created_at DESC;
    END get_dashboard_summary;

    -- ── get_audit_history ─────────────────────────────────────
    PROCEDURE get_audit_history(
        p_user_id     IN  NUMBER,
        p_action_type IN  VARCHAR2 DEFAULT NULL,
        p_roadmap_id  IN  NUMBER   DEFAULT NULL,
        p_limit       IN  NUMBER   DEFAULT 100,
        p_cursor      OUT SYS_REFCURSOR
    ) AS
        v_limit       NUMBER := LEAST(GREATEST(NVL(p_limit, 100), 1), 250);
        v_action_type VARCHAR2(50) := NULLIF(UPPER(TRIM(p_action_type)), '');
    BEGIN
        OPEN p_cursor FOR
            SELECT pl.log_id,
                   pl.roadmap_id,
                   ui.interest_name,
                   pl.action_type,
                   pl.reference_id,
                   pl.old_value,
                   pl.new_value,
                   pl.log_message,
                   pl.logged_at
            FROM   PROGRESS_LOG pl
            LEFT JOIN ROADMAPS r
                   ON r.roadmap_id = pl.roadmap_id
            LEFT JOIN USER_INTERESTS ui
                   ON ui.interest_id = r.interest_id
            WHERE  pl.user_id = p_user_id
            AND    (v_action_type IS NULL OR pl.action_type = v_action_type)
            AND    (p_roadmap_id  IS NULL OR pl.roadmap_id  = p_roadmap_id)
            ORDER  BY pl.logged_at DESC, pl.log_id DESC
            FETCH  FIRST v_limit ROWS ONLY;
    END get_audit_history;

    -- ── get_analytics_summary ─────────────────────────────────
    PROCEDURE get_analytics_summary(
        p_user_id                    IN  NUMBER,
        p_summary_cursor             OUT SYS_REFCURSOR,
        p_weekly_trend_cursor        OUT SYS_REFCURSOR,
        p_roadmap_comparison_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_summary_cursor FOR
            SELECT (SELECT COUNT(*) FROM ROADMAPS WHERE user_id = p_user_id) AS total_roadmaps,
                   (SELECT COUNT(*) FROM ROADMAPS WHERE user_id = p_user_id AND status = 'active') AS active_roadmaps,
                   (SELECT COUNT(*) FROM ROADMAPS WHERE user_id = p_user_id AND status = 'completed') AS completed_roadmaps,
                   (SELECT COUNT(*) FROM WEEKLY_TASKS WHERE user_id = p_user_id) AS total_tasks,
                   (SELECT COUNT(*) FROM WEEKLY_TASKS WHERE user_id = p_user_id AND is_completed = 1) AS done_tasks,
                   (SELECT COUNT(*) FROM WEEKLY_TASKS WHERE user_id = p_user_id AND is_completed = 0) AS pending_tasks,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    JOIN   ROADMAPS r ON r.roadmap_id = wt.roadmap_id
                    WHERE  wt.user_id      = p_user_id
                    AND    r.status        = 'active'
                    AND    wt.is_completed = 0
                    AND    wt.due_date     < TRUNC(SYSDATE)) AS overdue_tasks,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN is_completed = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   WEEKLY_TASKS
                       WHERE  user_id = p_user_id
                   ), 0) AS overall_task_pct,
                   (SELECT COUNT(*) FROM MONTHLY_MILESTONES WHERE user_id = p_user_id) AS total_milestones,
                   (SELECT COUNT(*) FROM MONTHLY_MILESTONES WHERE user_id = p_user_id AND is_achieved = 1) AS achieved_milestones,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN is_achieved = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   MONTHLY_MILESTONES
                       WHERE  user_id = p_user_id
                   ), 0) AS milestone_pct,
                   (SELECT NVL(SUM(CASE WHEN is_completed = 1 THEN estimated_hours ELSE 0 END), 0)
                    FROM   WEEKLY_TASKS WHERE user_id = p_user_id) AS hours_done,
                   (SELECT NVL(SUM(estimated_hours), 0)
                    FROM   WEEKLY_TASKS WHERE user_id = p_user_id) AS hours_total
            FROM   DUAL;

        OPEN p_weekly_trend_cursor FOR
            SELECT TO_CHAR(TRUNC(wt.completed_at, 'IW'), 'YYYY-MM-DD') AS week_start,
                   COUNT(*)                                            AS tasks_completed,
                   NVL(SUM(wt.estimated_hours), 0)                     AS hours_completed
            FROM   WEEKLY_TASKS wt
            WHERE  wt.user_id      = p_user_id
            AND    wt.is_completed = 1
            AND    wt.completed_at IS NOT NULL
            GROUP  BY TRUNC(wt.completed_at, 'IW')
            ORDER  BY TRUNC(wt.completed_at, 'IW') DESC
            FETCH  FIRST 12 ROWS ONLY;

        OPEN p_roadmap_comparison_cursor FOR
            SELECT r.roadmap_id,
                   ui.interest_name,
                   ui.skill_level,
                   r.status,
                   CASE
                       WHEN ui.is_active = 0 THEN 'deactivated'
                       ELSE r.status
                   END AS effective_status,
                   r.current_week,
                   r.total_weeks,
                   (SELECT COUNT(*) FROM WEEKLY_TASKS wt WHERE wt.roadmap_id = r.roadmap_id) AS total_tasks,
                   (SELECT COUNT(*) FROM WEEKLY_TASKS wt WHERE wt.roadmap_id = r.roadmap_id AND wt.is_completed = 1) AS done_tasks,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   WEEKLY_TASKS wt
                       WHERE  wt.roadmap_id = r.roadmap_id
                   ), 0) AS task_pct,
                   (SELECT COUNT(*) FROM MONTHLY_MILESTONES mm WHERE mm.roadmap_id = r.roadmap_id) AS total_milestones,
                   (SELECT COUNT(*) FROM MONTHLY_MILESTONES mm WHERE mm.roadmap_id = r.roadmap_id AND mm.is_achieved = 1) AS achieved_milestones,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN mm.is_achieved = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   MONTHLY_MILESTONES mm
                       WHERE  mm.roadmap_id = r.roadmap_id
                   ), 0) AS milestone_pct,
                   (SELECT NVL(SUM(CASE WHEN wt.is_completed = 1 THEN wt.estimated_hours ELSE 0 END), 0)
                    FROM   WEEKLY_TASKS wt WHERE wt.roadmap_id = r.roadmap_id) AS hours_done,
                   (SELECT NVL(SUM(wt.estimated_hours), 0)
                    FROM   WEEKLY_TASKS wt WHERE wt.roadmap_id = r.roadmap_id) AS hours_total
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.user_id = p_user_id
            ORDER  BY CASE WHEN r.status = 'active' THEN 0 ELSE 1 END, r.created_at DESC;
    END get_analytics_summary;

END PKG_PROGRESS;
/

-- ============================================================
-- TRIGGER 1: TRG_USERS_AUDIT
-- Auto-formats email to lowercase and name to INITCAP on INSERT
-- ============================================================
CREATE OR REPLACE TRIGGER TRG_USERS_AUDIT
BEFORE INSERT ON USERS
FOR EACH ROW
BEGIN
    :NEW.email      := LOWER(TRIM(:NEW.email));
    :NEW.full_name  := INITCAP(TRIM(:NEW.full_name));
    :NEW.created_at := SYSTIMESTAMP;
END TRG_USERS_AUDIT;
/

-- ============================================================
-- TRIGGER 2: TRG_TASK_COMPLETE
-- Compound trigger on WEEKLY_TASKS to avoid ORA-04091 mutating table
-- Handles streak logic, task audit logging, and week completion logging
-- ============================================================
CREATE OR REPLACE TRIGGER TRG_TASK_COMPLETE
FOR UPDATE OF is_completed ON WEEKLY_TASKS
COMPOUND TRIGGER
    TYPE t_week_rec IS RECORD (
        roadmap_id  WEEKLY_TASKS.roadmap_id%TYPE,
        user_id     WEEKLY_TASKS.user_id%TYPE,
        week_number WEEKLY_TASKS.week_number%TYPE
    );
    TYPE t_week_tab IS TABLE OF t_week_rec INDEX BY PLS_INTEGER;
    g_weeks t_week_tab;

    AFTER EACH ROW IS
        v_old_streak NUMBER := 0;
        v_streak     NUMBER := 0;
        v_last_day   DATE;
        v_today      DATE   := TRUNC(SYSDATE);
        v_exists     BOOLEAN := FALSE;
        v_idx        PLS_INTEGER;
    BEGIN
        IF :NEW.is_completed = 1 AND :OLD.is_completed = 0 THEN
            -- Get current streak
            BEGIN
                SELECT NVL(streak_count, 0) INTO v_old_streak
                FROM   USERS
                WHERE  user_id = :NEW.user_id;
            EXCEPTION
                WHEN NO_DATA_FOUND THEN v_old_streak := 0;
            END;
            v_streak := v_old_streak;

            -- Get last task-completion date
            SELECT MAX(TRUNC(logged_at)) INTO v_last_day
            FROM   PROGRESS_LOG
            WHERE  user_id     = :NEW.user_id
            AND    action_type = 'TASK_COMPLETE';

            -- Streak calculation
            IF v_last_day IS NULL THEN
                v_streak := 1;
            ELSIF v_last_day = v_today THEN
                NULL;                          -- same day: keep current streak
            ELSIF v_last_day = v_today - 1 THEN
                v_streak := v_streak + 1;      -- consecutive day: extend streak
            ELSE
                v_streak := 1;                 -- gap: reset streak
            END IF;

            -- Update streak on USERS
            UPDATE USERS
            SET    streak_count = v_streak
            WHERE  user_id      = :NEW.user_id;

            -- Log task completion with old_value/new_value streak transition
            INSERT INTO PROGRESS_LOG
                (user_id, roadmap_id, action_type, reference_id, old_value, new_value, log_message)
            VALUES
                (:NEW.user_id,
                 :NEW.roadmap_id,
                 'TASK_COMPLETE',
                 :NEW.task_id,
                 TO_CHAR(v_old_streak),
                 TO_CHAR(v_streak),
                 'Completed: "' || SUBSTR(:NEW.task_title, 1, 100) ||
                 '" | Streak: ' || v_streak);

            -- Record unique (roadmap_id, week_number) to check in AFTER STATEMENT
            FOR i IN 1 .. g_weeks.COUNT LOOP
                IF g_weeks(i).roadmap_id = :NEW.roadmap_id
                   AND g_weeks(i).week_number = :NEW.week_number THEN
                    v_exists := TRUE;
                    EXIT;
                END IF;
            END LOOP;

            IF NOT v_exists THEN
                v_idx := g_weeks.COUNT + 1;
                g_weeks(v_idx).roadmap_id  := :NEW.roadmap_id;
                g_weeks(v_idx).user_id     := :NEW.user_id;
                g_weeks(v_idx).week_number := :NEW.week_number;
            END IF;
        END IF;
    END AFTER EACH ROW;

    AFTER STATEMENT IS
        v_total_week     NUMBER;
        v_pending_week   NUMBER;
        v_already_logged NUMBER;
    BEGIN
        FOR i IN 1 .. g_weeks.COUNT LOOP
            SELECT COUNT(*),
                   COUNT(CASE WHEN is_completed = 0 THEN 1 END)
            INTO   v_total_week, v_pending_week
            FROM   WEEKLY_TASKS
            WHERE  roadmap_id  = g_weeks(i).roadmap_id
            AND    week_number = g_weeks(i).week_number;

            IF v_total_week > 0 AND v_pending_week = 0 THEN
                SELECT COUNT(*)
                INTO   v_already_logged
                FROM   PROGRESS_LOG
                WHERE  user_id      = g_weeks(i).user_id
                AND    roadmap_id   = g_weeks(i).roadmap_id
                AND    action_type  = 'WEEK_COMPLETED'
                AND    reference_id = g_weeks(i).week_number;

                IF v_already_logged = 0 THEN
                    INSERT INTO PROGRESS_LOG
                        (user_id, roadmap_id, action_type, reference_id, new_value, log_message)
                    VALUES
                        (g_weeks(i).user_id,
                         g_weeks(i).roadmap_id,
                         'WEEK_COMPLETED',
                         g_weeks(i).week_number,
                         TO_CHAR(v_total_week) || ' tasks',
                         'Week ' || g_weeks(i).week_number || ' fully completed!');
                END IF;
            END IF;
        END LOOP;
        g_weeks.DELETE;
    EXCEPTION
        WHEN OTHERS THEN
            g_weeks.DELETE;
            RAISE;
    END AFTER STATEMENT;
END TRG_TASK_COMPLETE;
/

-- ============================================================
-- TRIGGER 3: TRG_MILESTONE_ACHIEVED
-- Fires AFTER UPDATE on MONTHLY_MILESTONES when is_achieved = 1
-- ============================================================
CREATE OR REPLACE TRIGGER TRG_MILESTONE_ACHIEVED
AFTER UPDATE OF is_achieved ON MONTHLY_MILESTONES
FOR EACH ROW
WHEN (NEW.is_achieved = 1 AND OLD.is_achieved = 0)
BEGIN
    INSERT INTO PROGRESS_LOG
        (user_id, roadmap_id, action_type, reference_id, old_value, new_value, log_message)
    VALUES
        (:NEW.user_id,
         :NEW.roadmap_id,
         'MILESTONE_ACHIEVED',
         :NEW.milestone_id,
         'pending',
         'achieved',
         'Milestone achieved: ' || SUBSTR(:NEW.milestone_title, 1, 200));
EXCEPTION
    WHEN OTHERS THEN NULL;
END TRG_MILESTONE_ACHIEVED;
/

-- ============================================================
-- REPORTING PROCEDURE 1: RPT_WEEKLY_SUMMARY
-- Uses an explicit named cursor to loop active roadmaps
-- ============================================================
CREATE OR REPLACE PROCEDURE RPT_WEEKLY_SUMMARY(
    p_user_id IN  NUMBER,
    p_cursor  OUT SYS_REFCURSOR
) AS
    -- Named explicit cursor (demonstrates cursor usage for resume)
    CURSOR c_active_roadmaps IS
        SELECT roadmap_id, current_week
        FROM   ROADMAPS
        WHERE  user_id = p_user_id
        AND    status  = 'active';
BEGIN
    OPEN p_cursor FOR
        SELECT ui.interest_name,
               r.current_week,
               r.total_weeks,
               COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END)        AS tasks_done,
               COUNT(CASE WHEN wt.is_completed = 0 THEN 1 END)        AS tasks_pending,
               COUNT(wt.task_id)                                       AS tasks_total,
               ROUND(
                   COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END) /
                   NULLIF(COUNT(wt.task_id), 0) * 100, 1
               )                                                       AS completion_pct
        FROM   ROADMAPS r
        JOIN   USER_INTERESTS ui
               ON ui.interest_id = r.interest_id
        LEFT JOIN WEEKLY_TASKS wt
               ON  wt.roadmap_id  = r.roadmap_id
               AND wt.week_number = r.current_week
        WHERE  r.user_id = p_user_id
        AND    r.status  = 'active'
        GROUP  BY ui.interest_name, r.current_week, r.total_weeks
        ORDER  BY ui.interest_name;
END RPT_WEEKLY_SUMMARY;
/

-- ============================================================
-- REPORTING PROCEDURE 2: RPT_OVERDUE_TASKS
-- Returns tasks that have passed their due date
-- ============================================================
CREATE OR REPLACE PROCEDURE RPT_OVERDUE_TASKS(
    p_user_id IN  NUMBER,
    p_cursor  OUT SYS_REFCURSOR
) AS
BEGIN
    OPEN p_cursor FOR
        SELECT wt.task_id,
               wt.task_title,
               wt.due_date,
               TRUNC(SYSDATE) - wt.due_date  AS days_overdue,
               ui.interest_name,
               r.current_week
        FROM   WEEKLY_TASKS wt
        JOIN   ROADMAPS r
               ON r.roadmap_id = wt.roadmap_id
        JOIN   USER_INTERESTS ui
               ON ui.interest_id = r.interest_id
        WHERE  wt.user_id      = p_user_id
        AND    wt.is_completed = 0
        AND    wt.due_date    < TRUNC(SYSDATE)
        ORDER  BY wt.due_date ASC;
END RPT_OVERDUE_TASKS;
/

COMMIT;

-- ============================================================
-- VERIFICATION QUERY — run after all 4 files to confirm setup
-- ============================================================
SELECT object_name,
       object_type,
       status,
       CASE WHEN status = 'VALID' THEN 'OK' ELSE '*** CHECK ***' END AS result
FROM   user_objects
WHERE  object_name IN (
    'PKG_AUTH', 'PKG_ROADMAP', 'PKG_PROGRESS',
    'TRG_TASK_COMPLETE', 'TRG_MILESTONE_ACHIEVED', 'TRG_USERS_AUDIT',
    'RPT_WEEKLY_SUMMARY', 'RPT_OVERDUE_TASKS'
)
ORDER  BY object_type, object_name;
