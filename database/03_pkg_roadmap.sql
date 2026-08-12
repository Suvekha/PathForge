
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
/

-- Verify
SELECT object_name, object_type, status
FROM   user_objects
WHERE  object_name = 'PKG_ROADMAP'
ORDER  BY object_type;
