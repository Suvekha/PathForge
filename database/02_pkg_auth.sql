-- ============================================================
-- PATHFORGE: PERSONALIZED ROADMAP TRACKER
-- File 02: PKG_AUTH - User Authentication Package
-- Run AFTER 01_schema.sql
-- ============================================================

-- ── PACKAGE SPECIFICATION ───────────────────────────────────
CREATE OR REPLACE PACKAGE PKG_AUTH AS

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
/

-- ── PACKAGE BODY ─────────────────────────────────────────────
CREATE OR REPLACE PACKAGE BODY PKG_AUTH AS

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
/

-- Verify
SELECT object_name, object_type, status
FROM   user_objects
WHERE  object_name = 'PKG_AUTH'
ORDER  BY object_type;
