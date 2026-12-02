-- ============================================================
-- PATHFORGE: PERSONALIZED ROADMAP TRACKER
-- File 05: Test Data + End-to-End Verification
-- Run AFTER 04_pkg_progress_triggers.sql
-- Run this to confirm everything works before starting the app
-- ============================================================

SET SERVEROUTPUT ON SIZE UNLIMITED;

-- ============================================================
-- SECTION 1: Test PKG_AUTH — register two users
-- ============================================================
DECLARE
    v_uid     NUMBER;
    v_status  VARCHAR2(20);
    v_message VARCHAR2(200);
BEGIN
    DBMS_OUTPUT.PUT_LINE('=== TEST 1: Register User 1 ===');
    PKG_AUTH.register_user(
        p_full_name     => 'Arjun Sharma',
        p_email         => 'arjun@example.com',
        -- bcrypt hash of password "Test@1234" (60-char hash format)
        p_password_hash => '$2a$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
        p_user_id       => v_uid,
        p_status        => v_status,
        p_message       => v_message
    );
    DBMS_OUTPUT.PUT_LINE('Status : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Message: ' || v_message);
    DBMS_OUTPUT.PUT_LINE('User ID: ' || NVL(TO_CHAR(v_uid), 'NULL'));
END;
/

DECLARE
    v_uid     NUMBER;
    v_status  VARCHAR2(20);
    v_message VARCHAR2(200);
BEGIN
    DBMS_OUTPUT.PUT_LINE('=== TEST 2: Register User 2 ===');
    PKG_AUTH.register_user(
        p_full_name     => 'Priya Nair',
        p_email         => 'priya@example.com',
        p_password_hash => '$2a$12$xyzxyzxyzxyzxyzxyzxyzu1234567890ABCDEFGHIJKLMNOPabcde',
        p_user_id       => v_uid,
        p_status        => v_status,
        p_message       => v_message
    );
    DBMS_OUTPUT.PUT_LINE('Status : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Message: ' || v_message);
    DBMS_OUTPUT.PUT_LINE('User ID: ' || NVL(TO_CHAR(v_uid), 'NULL'));
END;
/

DECLARE
    v_uid     NUMBER;
    v_status  VARCHAR2(20);
    v_message VARCHAR2(200);
BEGIN
    DBMS_OUTPUT.PUT_LINE('=== TEST 3: Duplicate email (should return ERROR) ===');
    PKG_AUTH.register_user(
        p_full_name     => 'Arjun Again',
        p_email         => 'arjun@example.com',
        p_password_hash => '$2a$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
        p_user_id       => v_uid,
        p_status        => v_status,
        p_message       => v_message
    );
    DBMS_OUTPUT.PUT_LINE('Status : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Message: ' || v_message);
END;
/

-- ============================================================
-- SECTION 2: Test PKG_AUTH — login
-- ============================================================
DECLARE
    v_uid    NUMBER;
    v_name   VARCHAR2(100);
    v_hash   VARCHAR2(255);
    v_status VARCHAR2(20);
    v_msg    VARCHAR2(200);
BEGIN
    DBMS_OUTPUT.PUT_LINE('=== TEST 4: Login User 1 ===');
    PKG_AUTH.login_user(
        p_email         => 'arjun@example.com',
        p_user_id       => v_uid,
        p_full_name     => v_name,
        p_password_hash => v_hash,
        p_status        => v_status,
        p_message       => v_msg
    );
    DBMS_OUTPUT.PUT_LINE('Status : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Name   : ' || NVL(v_name,'NULL'));
    DBMS_OUTPUT.PUT_LINE('User ID: ' || NVL(TO_CHAR(v_uid),'NULL'));
END;
/

-- ============================================================
-- SECTION 3: Save interests for User 1
-- ============================================================
DECLARE
    v_iid    NUMBER;
    v_status VARCHAR2(20);
    v_msg    VARCHAR2(200);
    v_uid    NUMBER;
BEGIN
    -- Get user ID
    SELECT user_id INTO v_uid FROM USERS WHERE email = 'arjun@example.com';

    DBMS_OUTPUT.PUT_LINE('=== TEST 5: Save Interest 1 (Python - beginner) ===');
    PKG_ROADMAP.save_interest(
        p_user_id       => v_uid,
        p_interest_name => 'Python Programming',
        p_skill_level   => 'beginner',
        p_target_weeks  => 12,
        p_depth_answers => '{"goal":"Get a job","style":"Hands-on projects","depth":"Solid working knowledge","time":"4-7 hours"}',
        p_interest_id   => v_iid,
        p_status        => v_status,
        p_message       => v_msg
    );
    DBMS_OUTPUT.PUT_LINE('Status     : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Interest ID: ' || NVL(TO_CHAR(v_iid),'NULL'));
END;
/

DECLARE
    v_iid    NUMBER;
    v_status VARCHAR2(20);
    v_msg    VARCHAR2(200);
    v_uid    NUMBER;
BEGIN
    SELECT user_id INTO v_uid FROM USERS WHERE email = 'arjun@example.com';

    DBMS_OUTPUT.PUT_LINE('=== TEST 6: Save Interest 2 (ML - intermediate) ===');
    PKG_ROADMAP.save_interest(
        p_user_id       => v_uid,
        p_interest_name => 'Machine Learning',
        p_skill_level   => 'intermediate',
        p_target_weeks  => 16,
        p_depth_answers => '{"goal":"Build personal projects","style":"Mix of everything","depth":"Professional-grade mastery","time":"8-15 hours"}',
        p_interest_id   => v_iid,
        p_status        => v_status,
        p_message       => v_msg
    );
    DBMS_OUTPUT.PUT_LINE('Status     : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Interest ID: ' || NVL(TO_CHAR(v_iid),'NULL'));
END;
/

-- ============================================================
-- SECTION 4: Create roadmaps for both interests
-- ============================================================
DECLARE
    v_rid    NUMBER;
    v_status VARCHAR2(20);
    v_uid    NUMBER;
    v_iid    NUMBER;
BEGIN
    SELECT user_id   INTO v_uid FROM USERS          WHERE email       = 'arjun@example.com';
    SELECT interest_id INTO v_iid FROM USER_INTERESTS WHERE interest_name = 'Python Programming' AND user_id = v_uid;

    DBMS_OUTPUT.PUT_LINE('=== TEST 7: Create Roadmap for Python ===');
    PKG_ROADMAP.create_roadmap(
        p_interest_id  => v_iid,
        p_user_id      => v_uid,
        p_roadmap_json => '{"summary":"12-week Python roadmap for beginners","totalWeeks":12}',
        p_ai_summary   => 'A structured 12-week Python roadmap starting from the ground up, covering syntax, data structures, OOP, and mini projects.',
        p_total_weeks  => 12,
        p_roadmap_id   => v_rid,
        p_status       => v_status
    );
    DBMS_OUTPUT.PUT_LINE('Status    : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Roadmap ID: ' || NVL(TO_CHAR(v_rid),'NULL'));
END;
/

DECLARE
    v_rid    NUMBER;
    v_status VARCHAR2(20);
    v_uid    NUMBER;
    v_iid    NUMBER;
BEGIN
    SELECT user_id   INTO v_uid FROM USERS          WHERE email       = 'arjun@example.com';
    SELECT interest_id INTO v_iid FROM USER_INTERESTS WHERE interest_name = 'Machine Learning' AND user_id = v_uid;

    DBMS_OUTPUT.PUT_LINE('=== TEST 8: Create Roadmap for ML ===');
    PKG_ROADMAP.create_roadmap(
        p_interest_id  => v_iid,
        p_user_id      => v_uid,
        p_roadmap_json => '{"summary":"16-week ML roadmap for intermediate learners","totalWeeks":16}',
        p_ai_summary   => 'A 16-week Machine Learning roadmap covering advanced concepts, real-world projects, and model deployment.',
        p_total_weeks  => 16,
        p_roadmap_id   => v_rid,
        p_status       => v_status
    );
    DBMS_OUTPUT.PUT_LINE('Status    : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Roadmap ID: ' || NVL(TO_CHAR(v_rid),'NULL'));
END;
/

-- ============================================================
-- SECTION 5: Insert weekly tasks for Python roadmap (Week 1)
-- ============================================================
DECLARE
    v_tid    NUMBER;
    v_uid    NUMBER;
    v_rid    NUMBER;
BEGIN
    SELECT u.user_id, r.roadmap_id
    INTO   v_uid, v_rid
    FROM   USERS u
    JOIN   USER_INTERESTS ui ON ui.user_id = u.user_id
    JOIN   ROADMAPS r        ON r.interest_id = ui.interest_id
    WHERE  u.email           = 'arjun@example.com'
    AND    ui.interest_name  = 'Python Programming'
    AND    r.status          = 'active';

    DBMS_OUTPUT.PUT_LINE('=== TEST 9: Insert 4 tasks for Python Week 1 ===');

    PKG_PROGRESS.insert_task(v_rid, v_uid, 1,
        'Set up your Python environment',
        'Install Python 3, VS Code, and the Python extension. Run your first Hello World script.',
        1.5, SYSDATE + 7, 1, v_tid);
    DBMS_OUTPUT.PUT_LINE('Task 1 ID: ' || NVL(TO_CHAR(v_tid),'NULL'));

    PKG_PROGRESS.insert_task(v_rid, v_uid, 1,
        'Learn Python variables and data types',
        'Study int, float, str, bool. Practice type conversions and basic arithmetic.',
        2.0, SYSDATE + 7, 2, v_tid);
    DBMS_OUTPUT.PUT_LINE('Task 2 ID: ' || NVL(TO_CHAR(v_tid),'NULL'));

    PKG_PROGRESS.insert_task(v_rid, v_uid, 1,
        'Practice input/output and string formatting',
        'Use input(), print(), f-strings, and .format() with at least 5 exercises.',
        2.0, SYSDATE + 7, 3, v_tid);
    DBMS_OUTPUT.PUT_LINE('Task 3 ID: ' || NVL(TO_CHAR(v_tid),'NULL'));

    PKG_PROGRESS.insert_task(v_rid, v_uid, 1,
        'Complete a beginner Python quiz',
        'Find an online quiz or write 10 quiz questions yourself and answer them.',
        1.0, SYSDATE + 7, 4, v_tid);
    DBMS_OUTPUT.PUT_LINE('Task 4 ID: ' || NVL(TO_CHAR(v_tid),'NULL'));
END;
/

-- ============================================================
-- SECTION 6: Insert monthly milestones for Python roadmap
-- ============================================================
DECLARE
    v_mid    NUMBER;
    v_uid    NUMBER;
    v_rid    NUMBER;
BEGIN
    SELECT u.user_id, r.roadmap_id
    INTO   v_uid, v_rid
    FROM   USERS u
    JOIN   USER_INTERESTS ui ON ui.user_id = u.user_id
    JOIN   ROADMAPS r        ON r.interest_id = ui.interest_id
    WHERE  u.email           = 'arjun@example.com'
    AND    ui.interest_name  = 'Python Programming'
    AND    r.status          = 'active';

    DBMS_OUTPUT.PUT_LINE('=== TEST 10: Insert Milestones for Python ===');

    PKG_PROGRESS.insert_milestone(v_rid, v_uid, 1,
        'Month 1 - Foundations complete',
        'You can write Python scripts using variables, loops, conditions, and functions independently.',
        1, v_mid);
    DBMS_OUTPUT.PUT_LINE('Milestone 1 ID: ' || NVL(TO_CHAR(v_mid),'NULL'));

    PKG_PROGRESS.insert_milestone(v_rid, v_uid, 2,
        'Month 2 - OOP and data structures',
        'You understand classes, objects, lists, dicts, and can build a working console app.',
        1, v_mid);
    DBMS_OUTPUT.PUT_LINE('Milestone 2 ID: ' || NVL(TO_CHAR(v_mid),'NULL'));

    PKG_PROGRESS.insert_milestone(v_rid, v_uid, 3,
        'Month 3 - Mini project shipped',
        'You have built and documented a complete mini Python project from scratch.',
        1, v_mid);
    DBMS_OUTPUT.PUT_LINE('Milestone 3 ID: ' || NVL(TO_CHAR(v_mid),'NULL'));
END;
/

-- ============================================================
-- SECTION 7: Test mark_task_complete and streak trigger
-- ============================================================
DECLARE
    v_tid    NUMBER;
    v_uid    NUMBER;
    v_status VARCHAR2(30);
    v_msg    VARCHAR2(200);
    v_streak NUMBER;
    v_done   NUMBER;
BEGIN
    SELECT u.user_id, wt.task_id
    INTO   v_uid, v_tid
    FROM   USERS u
    JOIN   WEEKLY_TASKS wt ON wt.user_id = u.user_id
    WHERE  u.email         = 'arjun@example.com'
    AND    wt.task_order   = 1
    AND    wt.week_number  = 1
    AND    ROWNUM          = 1;

    DBMS_OUTPUT.PUT_LINE('=== TEST 11: Mark Task 1 as complete ===');
    PKG_PROGRESS.mark_task_complete(
        p_task_id  => v_tid,
        p_user_id  => v_uid,
        p_status   => v_status,
        p_message  => v_msg,
        p_streak   => v_streak,
        p_all_done => v_done
    );
    DBMS_OUTPUT.PUT_LINE('Status  : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Message : ' || v_msg);
    DBMS_OUTPUT.PUT_LINE('Streak  : ' || v_streak);
    DBMS_OUTPUT.PUT_LINE('All done: ' || v_done);
END;
/

-- ============================================================
-- SECTION 8: Test mark_milestone_achieved
-- ============================================================
DECLARE
    v_mid    NUMBER;
    v_uid    NUMBER;
    v_status VARCHAR2(30);
    v_msg    VARCHAR2(200);
BEGIN
    SELECT u.user_id, mm.milestone_id
    INTO   v_uid, v_mid
    FROM   USERS u
    JOIN   MONTHLY_MILESTONES mm ON mm.user_id = u.user_id
    WHERE  u.email          = 'arjun@example.com'
    AND    mm.month_number  = 1
    AND    ROWNUM           = 1;

    DBMS_OUTPUT.PUT_LINE('=== TEST 12: Achieve Month 1 Milestone ===');
    PKG_PROGRESS.mark_milestone_achieved(
        p_milestone_id => v_mid,
        p_user_id      => v_uid,
        p_status       => v_status,
        p_message      => v_msg
    );
    DBMS_OUTPUT.PUT_LINE('Status : ' || v_status);
    DBMS_OUTPUT.PUT_LINE('Message: ' || v_msg);
END;
/

-- ============================================================
-- SECTION 9: Test advance_week
-- ============================================================
DECLARE
    v_rid    NUMBER;
    v_uid    NUMBER;
    v_status VARCHAR2(30);
BEGIN
    SELECT u.user_id, r.roadmap_id
    INTO   v_uid, v_rid
    FROM   USERS u
    JOIN   USER_INTERESTS ui ON ui.user_id = u.user_id
    JOIN   ROADMAPS r        ON r.interest_id = ui.interest_id
    WHERE  u.email          = 'arjun@example.com'
    AND    ui.interest_name = 'Python Programming'
    AND    r.status         = 'active';

    DBMS_OUTPUT.PUT_LINE('=== TEST 13: Advance to Week 2 ===');
    PKG_ROADMAP.advance_week(v_rid, v_uid, v_status);
    DBMS_OUTPUT.PUT_LINE('Status: ' || v_status);
END;
/

-- ============================================================
-- SECTION 10: Final verification queries
-- ============================================================
BEGIN
    DBMS_OUTPUT.PUT_LINE('=== FINAL: Table row counts ===');
END;
/

SELECT 'USERS'              AS tbl, COUNT(*) AS row_count FROM USERS
UNION ALL
SELECT 'USER_INTERESTS'     AS tbl, COUNT(*) AS row_count FROM USER_INTERESTS
UNION ALL
SELECT 'ROADMAPS'           AS tbl, COUNT(*) AS row_count FROM ROADMAPS
UNION ALL
SELECT 'WEEKLY_TASKS'       AS tbl, COUNT(*) AS row_count FROM WEEKLY_TASKS
UNION ALL
SELECT 'MONTHLY_MILESTONES' AS tbl, COUNT(*) AS row_count FROM MONTHLY_MILESTONES
UNION ALL
SELECT 'PROGRESS_LOG'       AS tbl, COUNT(*) AS row_count FROM PROGRESS_LOG;

-- Show all users
SELECT user_id, full_name, email, streak_count, total_tasks_done, is_active
FROM   USERS
ORDER  BY user_id;

-- Show all interests
SELECT i.interest_id, u.full_name, i.interest_name, i.skill_level,
       i.target_weeks, i.is_active
FROM   USER_INTERESTS i
JOIN   USERS u ON u.user_id = i.user_id
ORDER  BY i.interest_id;

-- Show all roadmaps with progress
SELECT r.roadmap_id,
       u.full_name,
       ui.interest_name,
       r.current_week,
       r.total_weeks,
       r.status,
       ROUND((r.current_week / NULLIF(r.total_weeks,0)) * 100, 1) AS pct
FROM   ROADMAPS r
JOIN   USERS u         ON u.user_id    = r.user_id
JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
ORDER  BY r.roadmap_id;

-- Show weekly tasks with completion status
SELECT wt.task_id,
       ui.interest_name,
       wt.week_number,
       SUBSTR(wt.task_title, 1, 40) AS task_title,
       wt.is_completed,
       wt.completed_at
FROM   WEEKLY_TASKS wt
JOIN   ROADMAPS r        ON r.roadmap_id  = wt.roadmap_id
JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
ORDER  BY wt.roadmap_id, wt.week_number, wt.task_order;

-- Show milestones
SELECT mm.milestone_id,
       ui.interest_name,
       mm.month_number,
       SUBSTR(mm.milestone_title, 1, 45) AS milestone_title,
       mm.is_achieved,
       mm.achieved_at
FROM   MONTHLY_MILESTONES mm
JOIN   ROADMAPS r        ON r.roadmap_id   = mm.roadmap_id
JOIN   USER_INTERESTS ui ON ui.interest_id = r.interest_id
ORDER  BY mm.roadmap_id, mm.month_number;

-- Show progress log (audit trail)
SELECT log_id,
       action_type,
       SUBSTR(log_message, 1, 60) AS log_message,
       logged_at
FROM   PROGRESS_LOG
ORDER  BY log_id;

COMMIT;
