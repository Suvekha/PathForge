
-- ============================================================
-- PATHFORGE: PERSONALIZED ROADMAP TRACKER
-- File 03: PKG_ROADMAP - Roadmap & Interest Management
-- Run AFTER 02_pkg_auth.sql
-- ============================================================

-- ── PACKAGE SPECIFICATION ───────────────────────────────────
CREATE OR REPLACE PACKAGE PKG_ROADMAP AS

    PROCEDURE save_interest(
        p_user_id       IN  NUMBER,
        p_interest_name IN  VARCHAR2,
        p_skill_level   IN  VARCHAR2,
        p_target_weeks  IN  NUMBER,
        p_depth_answers IN  CLOB,
        p_interest_id   OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2,
        p_commit        IN  NUMBER DEFAULT 1
    );

    PROCEDURE create_roadmap(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2,
        p_commit       IN  NUMBER DEFAULT 1
    );

    PROCEDURE get_user_interests(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE get_interest_by_id(
        p_interest_id IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_cursor      OUT SYS_REFCURSOR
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

    PROCEDURE get_roadmap_history(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    );

    PROCEDURE regenerate_interest(
        p_interest_id   IN  NUMBER,
        p_user_id       IN  NUMBER,
        p_roadmap_json  IN  CLOB,
        p_ai_summary    IN  VARCHAR2,
        p_total_weeks   IN  NUMBER,
        p_roadmap_id    OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_skill_level   IN  VARCHAR2 DEFAULT NULL,
        p_depth_answers IN  CLOB     DEFAULT NULL,
        p_commit        IN  NUMBER   DEFAULT 1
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
/

-- ── PACKAGE BODY ─────────────────────────────────────────────
CREATE OR REPLACE PACKAGE BODY PKG_ROADMAP AS

    -- ── save_interest ─────────────────────────────────────────
    PROCEDURE save_interest(
        p_user_id       IN  NUMBER,
        p_interest_name IN  VARCHAR2,
        p_skill_level   IN  VARCHAR2,
        p_target_weeks  IN  NUMBER,
        p_depth_answers IN  CLOB,
        p_interest_id   OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_message       OUT VARCHAR2,
        p_commit        IN  NUMBER DEFAULT 1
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

        INSERT INTO PROGRESS_LOG
            (user_id, action_type, reference_id, new_value, log_message)
        VALUES
            (p_user_id, 'INTEREST_ADDED', v_iid,
             LOWER(TRIM(p_skill_level)) || ' | ' || p_target_weeks || 'w',
             'Added: ' || TRIM(p_interest_name));

        IF p_commit = 1 THEN
            COMMIT;
        END IF;
        p_status  := 'SUCCESS';
        p_message := 'Interest saved';

    EXCEPTION
        WHEN OTHERS THEN
            IF p_commit = 1 THEN
                ROLLBACK;
            END IF;
            p_interest_id := NULL;
            RAISE;
    END save_interest;

    -- ── create_roadmap ────────────────────────────────────────
    PROCEDURE create_roadmap(
        p_interest_id  IN  NUMBER,
        p_user_id      IN  NUMBER,
        p_roadmap_json IN  CLOB,
        p_ai_summary   IN  VARCHAR2,
        p_total_weeks  IN  NUMBER,
        p_roadmap_id   OUT NUMBER,
        p_status       OUT VARCHAR2,
        p_commit       IN  NUMBER DEFAULT 1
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

        INSERT INTO PROGRESS_LOG
            (user_id, roadmap_id, action_type, reference_id, new_value, log_message)
        VALUES
            (p_user_id, v_rid, 'ROADMAP_CREATED', p_interest_id, p_total_weeks || 'w',
             'Roadmap created for interest_id: ' || p_interest_id);

        IF p_commit = 1 THEN
            COMMIT;
        END IF;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            IF p_commit = 1 THEN
                ROLLBACK;
            END IF;
            p_roadmap_id := NULL;
            RAISE;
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
                   ui.depth_answers,
                   ui.created_at,
                   r.roadmap_id,
                   r.status                                                    AS roadmap_status,
                   r.current_week,
                   r.total_weeks,
                   r.ai_summary,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   WEEKLY_TASKS wt
                       WHERE  wt.roadmap_id = r.roadmap_id
                   ), 0)                                                       AS progress_pct
            FROM   USER_INTERESTS ui
            LEFT JOIN ROADMAPS r
                   ON r.interest_id = ui.interest_id AND r.status = 'active'
            WHERE  ui.user_id  = p_user_id
            AND    ui.is_active = 1
            ORDER BY ui.created_at DESC;
    END get_user_interests;

    -- ── get_interest_by_id ────────────────────────────────────
    PROCEDURE get_interest_by_id(
        p_interest_id IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_cursor      OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT interest_id,
                   interest_name,
                   skill_level,
                   target_weeks,
                   depth_answers,
                   is_active,
                   created_at
            FROM   USER_INTERESTS
            WHERE  interest_id = p_interest_id
            AND    user_id     = p_user_id;
    END get_interest_by_id;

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
                   r.updated_at,
                   ui.interest_name,
                   ui.skill_level,
                   ui.target_weeks,
                   ui.is_active AS interest_is_active,
                   CASE
                       WHEN ui.is_active = 0 THEN 'deactivated'
                       ELSE r.status
                   END AS effective_status
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.roadmap_id = p_roadmap_id
            AND    r.user_id    = p_user_id;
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
    END get_all_roadmaps;

    -- ── get_roadmap_history ───────────────────────────────────
    PROCEDURE get_roadmap_history(
        p_user_id IN  NUMBER,
        p_cursor  OUT SYS_REFCURSOR
    ) AS
    BEGIN
        OPEN p_cursor FOR
            SELECT r.roadmap_id,
                   r.interest_id,
                   ui.interest_name,
                   ui.skill_level,
                   ui.is_active AS interest_is_active,
                   r.ai_summary,
                   r.total_weeks,
                   r.current_week,
                   r.status,
                   CASE
                       WHEN ui.is_active = 0 THEN 'deactivated'
                       ELSE r.status
                   END AS effective_status,
                   r.created_at,
                   r.updated_at,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id = r.roadmap_id) AS total_tasks,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.is_completed = 1)          AS done_tasks,
                   (SELECT COUNT(*)
                    FROM   WEEKLY_TASKS wt
                    WHERE  wt.roadmap_id   = r.roadmap_id
                    AND    wt.is_completed = 0)          AS pending_tasks,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN wt.is_completed = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   WEEKLY_TASKS wt
                       WHERE  wt.roadmap_id = r.roadmap_id
                   ), 0) AS progress_pct,
                   (SELECT COUNT(*)
                    FROM   MONTHLY_MILESTONES mm
                    WHERE  mm.roadmap_id = r.roadmap_id) AS total_milestones,
                   (SELECT COUNT(*)
                    FROM   MONTHLY_MILESTONES mm
                    WHERE  mm.roadmap_id  = r.roadmap_id
                    AND    mm.is_achieved = 1)           AS achieved_milestones,
                   NVL((
                       SELECT ROUND(
                                  COUNT(CASE WHEN mm.is_achieved = 1 THEN 1 END) /
                                  NULLIF(COUNT(*), 0) * 100, 1
                              )
                       FROM   MONTHLY_MILESTONES mm
                       WHERE  mm.roadmap_id = r.roadmap_id
                   ), 0) AS milestone_pct
            FROM   ROADMAPS r
            JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
            WHERE  r.user_id = p_user_id
            ORDER  BY r.created_at DESC, r.roadmap_id DESC;
    END get_roadmap_history;

    -- ── regenerate_interest ───────────────────────────────────
    PROCEDURE regenerate_interest(
        p_interest_id   IN  NUMBER,
        p_user_id       IN  NUMBER,
        p_roadmap_json  IN  CLOB,
        p_ai_summary    IN  VARCHAR2,
        p_total_weeks   IN  NUMBER,
        p_roadmap_id    OUT NUMBER,
        p_status        OUT VARCHAR2,
        p_skill_level   IN  VARCHAR2 DEFAULT NULL,
        p_depth_answers IN  CLOB     DEFAULT NULL,
        p_commit        IN  NUMBER   DEFAULT 1
    ) AS
        v_is_active   NUMBER;
        v_skill_level VARCHAR2(20);
        v_old_rid     NUMBER;
        v_new_rid     NUMBER;
    BEGIN
        -- Verify ownership and active status (lock row to prevent concurrent regeneration)
        BEGIN
            SELECT is_active
            INTO   v_is_active
            FROM   USER_INTERESTS
            WHERE  interest_id = p_interest_id
            AND    user_id     = p_user_id
            FOR UPDATE;
        EXCEPTION
            WHEN NO_DATA_FOUND THEN
                p_roadmap_id := NULL;
                p_status     := 'NOT_FOUND';
                RETURN;
        END;

        IF v_is_active = 0 THEN
            p_roadmap_id := NULL;
            p_status     := 'INACTIVE';
            RETURN;
        END IF;

        IF p_skill_level IS NOT NULL THEN
            v_skill_level := LOWER(TRIM(p_skill_level));
            IF v_skill_level NOT IN ('beginner','intermediate','advanced') THEN
                p_roadmap_id := NULL;
                p_status     := 'INVALID_LEVEL';
                RETURN;
            END IF;
        END IF;

        -- Update interest configuration if new values were provided
        UPDATE USER_INTERESTS
        SET    skill_level   = NVL(v_skill_level, skill_level),
               target_weeks  = p_total_weeks,
               depth_answers = CASE
                                   WHEN p_depth_answers IS NOT NULL THEN p_depth_answers
                                   ELSE depth_answers
                               END
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id;

        -- Record latest active roadmap ID safely before pausing all active ones
        SELECT MAX(roadmap_id)
        INTO   v_old_rid
        FROM   ROADMAPS
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id
        AND    status      = 'active';

        UPDATE ROADMAPS
        SET    status     = 'paused',
               updated_at = SYSTIMESTAMP
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id
        AND    status      = 'active';

        -- Create replacement roadmap
        INSERT INTO ROADMAPS
            (interest_id, user_id, roadmap_json, ai_summary, total_weeks)
        VALUES
            (p_interest_id, p_user_id, p_roadmap_json,
             SUBSTR(p_ai_summary, 1, 490), p_total_weeks)
        RETURNING roadmap_id INTO v_new_rid;

        p_roadmap_id := v_new_rid;

        INSERT INTO PROGRESS_LOG
            (user_id, roadmap_id, action_type, reference_id, old_value, new_value, log_message)
        VALUES
            (p_user_id, v_new_rid, 'ROADMAP_REGENERATED', p_interest_id,
             NVL(TO_CHAR(v_old_rid), 'N/A'), TO_CHAR(v_new_rid),
             'Replaced roadmap ' || NVL(TO_CHAR(v_old_rid), 'N/A') || ' with ' || v_new_rid);

        IF p_commit = 1 THEN
            COMMIT;
        END IF;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            IF p_commit = 1 THEN
                ROLLBACK;
            END IF;
            p_roadmap_id := NULL;
            RAISE;
    END regenerate_interest;

    -- ── advance_week ──────────────────────────────────────────
    PROCEDURE advance_week(
        p_roadmap_id IN  NUMBER,
        p_user_id    IN  NUMBER,
        p_status     OUT VARCHAR2
    ) AS
        v_current   NUMBER;
        v_total     NUMBER;
        v_rm_status VARCHAR2(20);
    BEGIN
        SELECT current_week, total_weeks, status
        INTO   v_current, v_total, v_rm_status
        FROM   ROADMAPS
        WHERE  roadmap_id = p_roadmap_id
        AND    user_id    = p_user_id
        FOR UPDATE;

        IF v_rm_status = 'paused' THEN
            p_status := 'PAUSED';
            RETURN;
        END IF;

        IF v_rm_status = 'completed' THEN
            p_status := 'ALREADY_COMPLETED';
            RETURN;
        END IF;

        IF v_current >= v_total THEN
            UPDATE ROADMAPS
            SET    status     = 'completed',
                   updated_at = SYSTIMESTAMP
            WHERE  roadmap_id = p_roadmap_id;

            INSERT INTO PROGRESS_LOG
                (user_id, roadmap_id, action_type, reference_id, old_value, new_value, log_message)
            VALUES
                (p_user_id, p_roadmap_id, 'ROADMAP_COMPLETED', p_roadmap_id,
                 'active', 'completed',
                 'Completed all ' || v_total || ' weeks of roadmap #' || p_roadmap_id);

            p_status := 'COMPLETED';
        ELSE
            UPDATE ROADMAPS
            SET    current_week = current_week + 1,
                   updated_at   = SYSTIMESTAMP
            WHERE  roadmap_id   = p_roadmap_id;

            INSERT INTO PROGRESS_LOG
                (user_id, roadmap_id, action_type, reference_id, old_value, new_value, log_message)
            VALUES
                (p_user_id, p_roadmap_id, 'WEEK_ADVANCED', p_roadmap_id,
                 'Week ' || v_current, 'Week ' || (v_current + 1),
                 'Advanced from Week ' || v_current || ' to Week ' || (v_current + 1));

            p_status := 'ADVANCED';
        END IF;

        COMMIT;

    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            p_status := 'NOT_FOUND';
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END advance_week;

    -- ── deactivate_interest ───────────────────────────────────
    PROCEDURE deactivate_interest(
        p_interest_id IN  NUMBER,
        p_user_id     IN  NUMBER,
        p_status      OUT VARCHAR2
    ) AS
        v_is_active     NUMBER;
        v_interest_name VARCHAR2(200);
    BEGIN
        BEGIN
            SELECT is_active, interest_name
            INTO   v_is_active, v_interest_name
            FROM   USER_INTERESTS
            WHERE  interest_id = p_interest_id
            AND    user_id     = p_user_id
            FOR UPDATE;
        EXCEPTION
            WHEN NO_DATA_FOUND THEN
                p_status := 'NOT_FOUND';
                RETURN;
        END;

        IF v_is_active = 0 THEN
            p_status := 'ALREADY_DEACTIVATED';
            RETURN;
        END IF;

        UPDATE USER_INTERESTS
        SET    is_active = 0
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id;

        UPDATE ROADMAPS
        SET    status     = 'paused',
               updated_at = SYSTIMESTAMP
        WHERE  interest_id = p_interest_id
        AND    user_id     = p_user_id
        AND    status      = 'active';

        INSERT INTO PROGRESS_LOG
            (user_id, action_type, reference_id, old_value, new_value, log_message)
        VALUES
            (p_user_id, 'INTEREST_DEACTIVATED', p_interest_id, 'active', 'deactivated',
             'Deactivated: ' || SUBSTR(v_interest_name, 1, 200));

        COMMIT;
        p_status := 'SUCCESS';

    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END deactivate_interest;

END PKG_ROADMAP;
/

-- Verify
SELECT object_name, object_type, status
FROM   user_objects
WHERE  object_name = 'PKG_ROADMAP'
ORDER  BY object_type;
