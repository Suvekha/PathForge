-- PathForge deployed PL/SQL backup
-- Generated: 2026-12-02T17:05:35.224Z

-- ===== PACKAGE PKG_AUTH =====

  CREATE OR REPLACE EDITIONABLE PACKAGE "ROADMAP"."PKG_AUTH" AS

    PROCEDURE register_user(
        p_full_name     IN  VARCHAR2,
        p_email         IN  VARCHAR2,
        p_password_hash IN  VARCHAR2,
        p_user_id       OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    );

    PROCEDURE login_user(
        p_email         IN  VARCHAR2,
        p_user_id       OUT NUMBER,
        p_full_name     OUT VARCHAR2,
        p_password_hash OUT VARCHAR2,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    );

    PROCEDURE update_last_login(
        p_user_id IN NUMBER
    );

    PROCEDURE get_user_profile(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE deactivate_user(
        p_user_id IN  NUMBER,
        p_status  OUT VARCHAR2
    );

END PKG_AUTH;

CREATE OR REPLACE EDITIONABLE PACKAGE BODY "ROADMAP"."PKG_AUTH" AS

    -- ── register_user ─────────────────────────────────────────
    PROCEDURE register_user(
        p_full_name     IN  VARCHAR2,
        p_email         IN  VARCHAR2,
        p_password_hash IN  VARCHAR2,
        p_user_id       OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    ) AS
        v_count  NUMBER;
        v_email  VARCHAR2(150);
        v_uid    NUMBER;
    BEGIN
        v_email := LOWER(TRIM(p_email));

        -- Guard: email must not be blank
        IF v_email IS NULL OR LENGTH(v_email) = 0 THEN
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Email cannot be blank';
            RETURN;
        END IF;

        -- Guard: name length
        IF p_full_name IS NULL OR LENGTH(TRIM(p_full_name)) < 2 THEN
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Full name must be at least 2 characters';
            RETURN;
        END IF;

        -- Guard: hash must look like a real bcrypt hash
        IF p_password_hash IS NULL OR LENGTH(p_password_hash) < 10 THEN
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Invalid password hash';
            RETURN;
        END IF;

        -- Guard: duplicate email
        SELECT COUNT(*) INTO v_count
        FROM   USERS
        WHERE  email = v_email AND is_active = 1;

        IF v_count > 0 THEN
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Email already registered';
            RETURN;
        END IF;

        -- Insert user
        INSERT INTO USERS (full_name, email, password_hash)
        VALUES (TRIM(p_full_name), v_email, p_password_hash)
        RETURNING user_id INTO v_uid;

        p_user_id := v_uid;

        -- Audit log
        INSERT INTO PROGRESS_LOG (user_id, action_type, log_message)
        VALUES (v_uid, 'USER_REGISTERED', 'New account: ' || v_email);

        COMMIT;
        p_status  := 'SUCCESS';
        p_message := 'User registered successfully';

    EXCEPTION
        WHEN DUP_VAL_ON_INDEX THEN
            ROLLBACK;
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Email already registered';
        WHEN OTHERS THEN
            ROLLBACK;
            p_user_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Registration failed: ' || SQLERRM;
    END register_user;

    -- ── login_user ────────────────────────────────────────────
    PROCEDURE login_user(
        p_email         IN  VARCHAR2,
        p_user_id       OUT NUMBER,
        p_full_name     OUT VARCHAR2,
        p_password_hash OUT VARCHAR2,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    ) AS
        v_is_active NUMBER;
    BEGIN
        SELECT user_id, full_name, password_hash, is_active
        INTO   p_user_id, p_full_name, p_password_hash, v_is_active
        FROM   USERS
        WHERE  email = LOWER(TRIM(p_email));

        IF v_is_active = 0 THEN
            p_user_id       := NULL;
            p_full_name     := NULL;
            p_password_hash := NULL;
            p_status        := 'ERROR';
            p_message       := 'Account is deactivated';
            RETURN;
        END IF;

        p_status  := 'SUCCESS';
        p_message := 'User found';

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_user_id       := NULL;
            p_full_name     := NULL;
            p_password_hash := NULL;
            p_status        := 'ERROR';
            p_message       := 'Email not registered';
        WHEN OTHERS THEN
            p_user_id       := NULL;
            p_full_name     := NULL;
            p_password_hash := NULL;
            p_status        := 'ERROR';
            p_message       := 'Login error: ' || SQLERRM;
    END login_user;

    -- ── update_last_login ─────────────────────────────────────
    PROCEDURE update_last_login(
        p_user_id IN NUMBER
    ) AS
    BEGIN
        UPDATE USERS
        SET    last_login = SYSTIMESTAMP
        WHERE  user_id   = p_user_id;
        COMMIT;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END update_last_login;

    -- ── get_user_profile ──────────────────────────────────────
    PROCEDURE get_user_profile(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT u.user_id,
                   u.full_name,
                   u.email,
                   u.created_at,
                   u.last_login,
                   u.streak_count,
                   u.total_tasks_done,
                   COUNT(ui.interest_id) AS total_interests
            FROM   USERS u
            LEFT JOIN USER_INTERESTS ui
                   ON ui.user_id = u.user_id AND ui.is_active = 1
            WHERE  u.user_id = p_user_id
            GROUP  BY u.user_id,
                      u.full_name,
                      u.email,
                      u.created_at,
                      u.last_login,
                      u.streak_count,
                      u.total_tasks_done;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_user_profile;

    -- ── deactivate_user ───────────────────────────────────────
    PROCEDURE deactivate_user(
        p_user_id IN  NUMBER,
        p_status  OUT VARCHAR2
    ) AS
    BEGIN
        UPDATE USERS SET is_active = 0 WHERE user_id = p_user_id;
        COMMIT;
        p_status := 'SUCCESS';
    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_status := 'ERROR: ' || SQLERRM;
    END deactivate_user;

END PKG_AUTH;


-- ===== PACKAGE PKG_ROADMAP =====

  CREATE OR REPLACE EDITIONABLE PACKAGE "ROADMAP"."PKG_ROADMAP" AS

    PROCEDURE save_interest(
        p_user_id       IN  NUMBER,
        p_interest_name IN  VARCHAR2,
        p_skill_level   IN  VARCHAR2,
        p_target_weeks  IN  NUMBER,
        p_depth_answers IN  CLOB,
        p_interest_id   OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    );

    PROCEDURE create_roadmap(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2
    );

    PROCEDURE get_user_interests(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE get_roadmap(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    );

    PROCEDURE get_all_roadmaps(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE regenerate_interest(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2
    );

    PROCEDURE advance_week(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_status     OUT VARCHAR2
    );

    PROCEDURE deactivate_interest(
        p_interest_id IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_status      OUT VARCHAR2
    );

END PKG_ROADMAP;

CREATE OR REPLACE EDITIONABLE PACKAGE BODY "ROADMAP"."PKG_ROADMAP" AS

    -- ── save_interest ─────────────────────────────────────────
    PROCEDURE save_interest(
        p_user_id       IN  NUMBER,
        p_interest_name IN  VARCHAR2,
        p_skill_level   IN  VARCHAR2,
        p_target_weeks  IN  NUMBER,
        p_depth_answers IN  CLOB,
        p_interest_id   OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2
    ) AS
        v_count NUMBER;
        v_iid   NUMBER;
    BEGIN
        -- Guard: skill level
        IF p_skill_level NOT IN ('beginner','intermediate','advanced') THEN
            p_interest_id := NULL;
            p_status  := 'ERROR';
            p_message := 'skill_level must be beginner, intermediate, or advanced';
            RETURN;
        END IF;

        -- Guard: duplicate active interest for same user
        SELECT COUNT(*) INTO v_count
        FROM   USER_INTERESTS
        WHERE  user_id              = p_user_id
        AND    UPPER(interest_name) = UPPER(TRIM(p_interest_name))
        AND    is_active            = 1;

        IF v_count > 0 THEN
            p_interest_id := NULL;
            p_status  := 'ERROR';
            p_message := 'You already have an active roadmap for this interest';
            RETURN;
        END IF;

        INSERT INTO USER_INTERESTS
            (user_id, interest_name, skill_level, target_weeks, depth_answers)
        VALUES
            (p_user_id,
             TRIM(p_interest_name),
             LOWER(TRIM(p_skill_level)),
             p_target_weeks,
             p_depth_answers)
        RETURNING interest_id INTO v_iid;

        p_interest_id := v_iid;

        INSERT INTO PROGRESS_LOG (user_id, action_type, reference_id, log_message)
        VALUES (p_user_id, 'INTEREST_ADDED', v_iid, 'Added: ' || TRIM(p_interest_name));

        COMMIT;
        p_status  := 'SUCCESS';
        p_message := 'Interest saved';

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_interest_id := NULL;
            p_status  := 'ERROR';
            p_message := 'Failed to save interest: ' || SQLERRM;
    END save_interest;

    -- ── create_roadmap ────────────────────────────────────────
    PROCEDURE create_roadmap(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2
    ) AS
        v_rid NUMBER;
    BEGIN
        INSERT INTO ROADMAPS
            (interest_id, user_id, roadmap_json, ai_summary, total_weeks)
        VALUES
            (p_interest_id, p_user_id, p_roadmap_json,
             SUBSTR(p_ai_summary, 1, 490), p_total_weeks)
        RETURNING roadmap_id INTO v_rid;

        p_roadmap_id := v_rid;

        INSERT INTO PROGRESS_LOG (user_id, roadmap_id, action_type, log_message)
        VALUES (p_user_id, v_rid, 'ROADMAP_CREATED',
                'Roadmap created for interest_id: ' || p_interest_id);

        COMMIT;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_roadmap_id := NULL;
            p_status     := 'ERROR: ' || SQLERRM;
    END create_roadmap;

    -- ── get_user_interests ────────────────────────────────────
    PROCEDURE get_user_interests(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT ui.interest_id,
                   ui.interest_name,
                   ui.skill_level,
                   ui.target_weeks,
                   ui.created_at,
                   r.roadmap_id,
                   r.status                                                    AS roadmap_status,
                   r.current_week,
                   r.total_weeks,
                   r.ai_summary,
                   ROUND((r.current_week / NULLIF(r.total_weeks, 0)) * 100, 1) AS progress_pct
            FROM   USER_INTERESTS ui
            LEFT JOIN ROADMAPS r
                   ON r.interest_id = ui.interest_id AND r.status = 'active'
            WHERE  ui.user_id  = p_user_id
            AND    ui.is_active = 1
            ORDER BY ui.created_at DESC;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_user_interests;

    -- ── get_roadmap ───────────────────────────────────────────
    PROCEDURE get_roadmap(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT r.roadmap_id,
                   r.interest_id,
                   r.roadmap_json,
                   r.ai_summary,
                   r.total_weeks,
                   r.current_week,
                   r.status,
                   r.created_at,
                   ui.interest_name,
                   ui.skill_level,
                   ui.target_weeks
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.roadmap_id = p_roadmap_id
            AND    r.user_id    = p_user_id;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_roadmap;

    -- ── get_all_roadmaps ──────────────────────────────────────
    PROCEDURE get_all_roadmaps(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT r.roadmap_id,
                   ui.interest_name,
                   ui.skill_level,
                   r.ai_summary,
                   r.total_weeks,
                   r.current_week,
                   r.status,
                   r.created_at,
                   ROUND((r.current_week / NULLIF(r.total_weeks, 0)) * 100, 1) AS progress_pct,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.week_number  = r.current_week
                    AND    wt.is_completed = 0)                                 AS pending_tasks_this_week,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.is_completed = 1)                                 AS total_tasks_done
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.user_id = p_user_id
            AND    r.status  = 'active'
            ORDER BY r.created_at DESC;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_all_roadmaps;

    -- ── regenerate_interest ───────────────────────────────────
    PROCEDURE regenerate_interest(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2
    ) AS
        v_old_rid NUMBER;
        v_new_rid NUMBER;
    BEGIN
        -- Pause old roadmap
        UPDATE ROADMAPS
        SET    status     = 'paused',
               updated_at = SYSTIMESTAMP
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id
        AND    status      = 'active'
        RETURNING roadmap_id INTO v_old_rid;

        -- Create replacement
        INSERT INTO ROADMAPS
            (interest_id, user_id, roadmap_json, ai_summary, total_weeks)
        VALUES
            (p_interest_id, p_user_id, p_roadmap_json,
             SUBSTR(p_ai_summary, 1, 490), p_total_weeks)
        RETURNING roadmap_id INTO v_new_rid;

        p_roadmap_id := v_new_rid;

        INSERT INTO PROGRESS_LOG (user_id, roadmap_id, action_type, log_message)
        VALUES (p_user_id, v_new_rid, 'ROADMAP_REGENERATED',
                'Replaced roadmap ' || NVL(TO_CHAR(v_old_rid),'N/A') || ' with ' || v_new_rid);

        COMMIT;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_roadmap_id := NULL;
            p_status     := 'ERROR: ' || SQLERRM;
    END regenerate_interest;

    -- ── advance_week ──────────────────────────────────────────
    PROCEDURE advance_week(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_status     OUT VARCHAR2
    ) AS
        v_current NUMBER;
        v_total   NUMBER;
    BEGIN
        SELECT current_week, total_weeks
        INTO   v_current, v_total
        FROM   ROADMAPS
        WHERE  roadmap_id = p_roadmap_id
        AND    user_id    = p_user_id;

        IF v_current >= v_total THEN
            UPDATE ROADMAPS
            SET    status     = 'completed',
                   updated_at = SYSTIMESTAMP
            WHERE  roadmap_id = p_roadmap_id;
            p_status := 'COMPLETED';
        ELSE
            UPDATE ROADMAPS
            SET    current_week = current_week + 1,
                   updated_at   = SYSTIMESTAMP
            WHERE  roadmap_id   = p_roadmap_id;
            p_status := 'ADVANCED';
        END IF;

        COMMIT;

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_status := 'ERROR: Roadmap not found';
        WHEN OTHERS THEN
            ROLLBACK;
            p_status := 'ERROR: ' || SQLERRM;
    END advance_week;

    -- ── deactivate_interest ───────────────────────────────────
    PROCEDURE deactivate_interest(
        p_interest_id IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_status      OUT VARCHAR2
    ) AS
    BEGIN
        UPDATE USER_INTERESTS
        SET    is_active = 0
        WHERE  interest_id = p_interest_id AND user_id = p_user_id;

        UPDATE ROADMAPS
        SET    status     = 'paused',
               updated_at = SYSTIMESTAMP
        WHERE  interest_id = p_interest_id AND user_id = p_user_id;

        COMMIT;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_status := 'ERROR: ' || SQLERRM;
    END deactivate_interest;

END PKG_ROADMAP;


-- ===== PACKAGE PKG_PROGRESS =====

  CREATE OR REPLACE EDITIONABLE PACKAGE "ROADMAP"."PKG_PROGRESS" AS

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
        p_week_number IN  NUMBER,
        p_cursor      OUT SYS_REFCURSOR
    );

    PROCEDURE get_current_week_tasks(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE get_monthly_milestones(
        p_roadmap_id IN  NUMBER,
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
        p_task_id     OUT NUMBER
    );

    PROCEDURE insert_milestone(
        p_roadmap_id   IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_month_number IN  NUMBER,
        p_title        IN  VARCHAR2,
        p_description  IN  VARCHAR2,
        p_order        IN  NUMBER,
        p_milestone_id OUT NUMBER
    );

    PROCEDURE get_dashboard_summary(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

END PKG_PROGRESS;

CREATE OR REPLACE EDITIONABLE PACKAGE BODY "ROADMAP"."PKG_PROGRESS" AS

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
        -- Fetch task details and ownership check
        SELECT roadmap_id, week_number, is_completed
        INTO   v_roadmap_id, v_week_number, v_already_done
        FROM   WEEKLY_TASKS
        WHERE  task_id  = p_task_id
        AND    user_id  = p_user_id;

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
            p_status   := 'ERROR';
            p_message  := SQLERRM;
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
        AND    user_id      = p_user_id;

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
            p_status  := 'ERROR';
            p_message := SQLERRM;
    END mark_milestone_achieved;

    -- ── get_weekly_tasks ──────────────────────────────────────
    PROCEDURE get_weekly_tasks(
        p_roadmap_id  IN  NUMBER,
        p_week_number IN  NUMBER,
        p_cursor      OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT task_id,
                   week_number,
                   task_title,
                   task_description,
                   estimated_hours,
                   is_completed,
                   completed_at,
                   due_date,
                   task_order
            FROM   WEEKLY_TASKS
            WHERE  roadmap_id  = p_roadmap_id
            AND    week_number = p_week_number
            ORDER  BY task_order, task_id;
    EXCEPTION
        WHEN OTHERS THEN NULL;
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
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_current_week_tasks;

    -- ── get_monthly_milestones ────────────────────────────────
    PROCEDURE get_monthly_milestones(
        p_roadmap_id IN  NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT milestone_id,
                   month_number,
                   milestone_title,
                   milestone_desc,
                   is_achieved,
                   achieved_at,
                   milestone_order
            FROM   MONTHLY_MILESTONES
            WHERE  roadmap_id = p_roadmap_id
            ORDER  BY month_number, milestone_order;
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_monthly_milestones;

    -- ── get_streak ────────────────────────────────────────────
    PROCEDURE get_streak(
        p_user_id    IN  NUMBER,
        p_streak     OUT NUMBER,
        p_total_done OUT NUMBER,
        p_cursor     OUT SYS_REFCURSOR
    ) AS
    BEGIN
        SELECT streak_count, total_tasks_done
        INTO   p_streak, p_total_done
        FROM   USERS
        WHERE  user_id = p_user_id;

        OPEN p_cursor FOR
            SELECT action_type, log_message, logged_at
            FROM   PROGRESS_LOG
            WHERE  user_id     = p_user_id
            AND    action_type IN ('TASK_COMPLETE','MILESTONE_ACHIEVED',
                                   'STREAK_UPDATE','WEEK_COMPLETED')
            ORDER  BY logged_at DESC
            FETCH  FIRST 20 ROWS ONLY;

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_streak     := 0;
            p_total_done := 0;
        WHEN OTHERS THEN
            p_streak     := 0;
            p_total_done := 0;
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
        p_task_id     OUT NUMBER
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
        COMMIT;

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_task_id := NULL;
    END insert_task;

    -- ── insert_milestone ──────────────────────────────────────
    PROCEDURE insert_milestone(
        p_roadmap_id   IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_month_number IN  NUMBER,
        p_title        IN  VARCHAR2,
        p_description  IN  VARCHAR2,
        p_order        IN  NUMBER,
        p_milestone_id OUT NUMBER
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
        COMMIT;

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            p_milestone_id := NULL;
    END insert_milestone;

    -- ── get_dashboard_summary ─────────────────────────────────
    PROCEDURE get_dashboard_summary(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT r.roadmap_id,
                   ui.interest_name,
                   ui.skill_level,
                   r.ai_summary,
                   r.current_week,
                   r.total_weeks,
                   r.status,
                   ROUND((r.current_week / NULLIF(r.total_weeks, 0)) * 100, 1) AS progress_pct,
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
    EXCEPTION
        WHEN OTHERS THEN NULL;
    END get_dashboard_summary;

END PKG_PROGRESS;


-- ===== TRIGGER TRG_USERS_AUDIT =====

  CREATE OR REPLACE EDITIONABLE TRIGGER "ROADMAP"."TRG_USERS_AUDIT" 
BEFORE INSERT ON USERS
FOR EACH ROW
BEGIN
    :NEW.email      := LOWER(TRIM(:NEW.email));
    :NEW.full_name  := INITCAP(TRIM(:NEW.full_name));
    :NEW.created_at := SYSTIMESTAMP;
END TRG_USERS_AUDIT;

ALTER TRIGGER "ROADMAP"."TRG_USERS_AUDIT" ENABLE

-- ===== TRIGGER TRG_TASK_COMPLETE =====

  CREATE OR REPLACE EDITIONABLE TRIGGER "ROADMAP"."TRG_TASK_COMPLETE" 
AFTER UPDATE OF is_completed ON WEEKLY_TASKS
FOR EACH ROW
 WHEN (NEW.is_completed = 1 AND OLD.is_completed = 0) DECLARE
    v_streak       NUMBER := 0;
    v_last_day     DATE;
    v_today        DATE   := TRUNC(SYSDATE);
    v_pending_week NUMBER := 0;
BEGIN
    -- Get current streak
    BEGIN
        SELECT streak_count INTO v_streak
        FROM   USERS
        WHERE  user_id = :NEW.user_id;
    EXCEPTION WHEN OTHERS THEN v_streak := 0;
    END;

    -- Get last task-completion date
    BEGIN
        SELECT MAX(TRUNC(logged_at)) INTO v_last_day
        FROM   PROGRESS_LOG
        WHERE  user_id     = :NEW.user_id
        AND    action_type = 'TASK_COMPLETE';
    EXCEPTION WHEN OTHERS THEN v_last_day := NULL;
    END;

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
    BEGIN
        UPDATE USERS
        SET    streak_count = v_streak
        WHERE  user_id      = :NEW.user_id;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    -- Log task completion
    BEGIN
        INSERT INTO PROGRESS_LOG
            (user_id, roadmap_id, action_type, reference_id, new_value, log_message)
        VALUES
            (:NEW.user_id,
             :NEW.roadmap_id,
             'TASK_COMPLETE',
             :NEW.task_id,
             TO_CHAR(v_streak),
             'Completed: "' || SUBSTR(:NEW.task_title, 1, 100) ||
             '" | Streak: ' || v_streak);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    -- Check if whole week is finished (exclude the row being updated)
    BEGIN
        SELECT COUNT(*) INTO v_pending_week
        FROM   WEEKLY_TASKS
        WHERE  roadmap_id   = :NEW.roadmap_id
        AND    week_number  = :NEW.week_number
        AND    is_completed = 0
        AND    task_id     <> :NEW.task_id;
    EXCEPTION WHEN OTHERS THEN v_pending_week := 1;
    END;

    IF v_pending_week = 0 THEN
        BEGIN
            INSERT INTO PROGRESS_LOG
                (user_id, roadmap_id, action_type, reference_id, log_message)
            VALUES
                (:NEW.user_id,
                 :NEW.roadmap_id,
                 'WEEK_COMPLETED',
                 :NEW.week_number,
                 'Week ' || :NEW.week_number || ' fully completed!');
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
    END IF;

EXCEPTION
    WHEN OTHERS THEN NULL;  -- Trigger must never block DML
END TRG_TASK_COMPLETE;

ALTER TRIGGER "ROADMAP"."TRG_TASK_COMPLETE" ENABLE

-- ===== TRIGGER TRG_MILESTONE_ACHIEVED =====

  CREATE OR REPLACE EDITIONABLE TRIGGER "ROADMAP"."TRG_MILESTONE_ACHIEVED" 
AFTER UPDATE OF is_achieved ON MONTHLY_MILESTONES
FOR EACH ROW
 WHEN (NEW.is_achieved = 1 AND OLD.is_achieved = 0) BEGIN
    INSERT INTO PROGRESS_LOG
        (user_id, roadmap_id, action_type, reference_id, log_message)
    VALUES
        (:NEW.user_id,
         :NEW.roadmap_id,
         'MILESTONE_ACHIEVED',
         :NEW.milestone_id,
         'Milestone achieved: ' || SUBSTR(:NEW.milestone_title, 1, 200));
EXCEPTION
    WHEN OTHERS THEN NULL;
END TRG_MILESTONE_ACHIEVED;

ALTER TRIGGER "ROADMAP"."TRG_MILESTONE_ACHIEVED" ENABLE

-- ===== PROCEDURE RPT_WEEKLY_SUMMARY =====

  CREATE OR REPLACE EDITIONABLE PROCEDURE "ROADMAP"."RPT_WEEKLY_SUMMARY" (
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
EXCEPTION
    WHEN OTHERS THEN NULL;
END RPT_WEEKLY_SUMMARY;


-- ===== PROCEDURE RPT_OVERDUE_TASKS =====

  CREATE OR REPLACE EDITIONABLE PROCEDURE "ROADMAP"."RPT_OVERDUE_TASKS" (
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
EXCEPTION
    WHEN OTHERS THEN NULL;
END RPT_OVERDUE_TASKS;


