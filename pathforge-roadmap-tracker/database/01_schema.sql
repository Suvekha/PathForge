-- ============================================================
-- PATHFORGE: PERSONALIZED ROADMAP TRACKER
-- File 01: Schema - Tables, Sequences, Indexes
-- Run this first in Oracle SQL Developer
-- ============================================================

-- Step 1: Drop child tables first (respecting FK constraints)
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE PROGRESS_LOG CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE WEEKLY_TASKS CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE MONTHLY_MILESTONES CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE ROADMAPS CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE USER_INTERESTS CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/
BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE USERS CASCADE CONSTRAINTS PURGE';
EXCEPTION WHEN OTHERS THEN NULL;
END;
/

-- Step 2: Drop sequences
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_USER_ID';      EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_INTEREST_ID';  EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_ROADMAP_ID';   EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_TASK_ID';      EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_MILESTONE_ID'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP SEQUENCE SEQ_LOG_ID';       EXCEPTION WHEN OTHERS THEN NULL; END;
/

-- ============================================================
-- SEQUENCES
-- ============================================================
CREATE SEQUENCE SEQ_USER_ID       START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;
CREATE SEQUENCE SEQ_INTEREST_ID   START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;
CREATE SEQUENCE SEQ_ROADMAP_ID    START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;
CREATE SEQUENCE SEQ_TASK_ID       START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;
CREATE SEQUENCE SEQ_MILESTONE_ID  START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;
CREATE SEQUENCE SEQ_LOG_ID        START WITH 1 INCREMENT BY 1 NOCACHE NOCYCLE;

-- ============================================================
-- TABLE 1: USERS
-- ============================================================
CREATE TABLE USERS (
    user_id          NUMBER          DEFAULT SEQ_USER_ID.NEXTVAL  PRIMARY KEY,
    full_name        VARCHAR2(100)   NOT NULL,
    email            VARCHAR2(150)   NOT NULL,
    password_hash    VARCHAR2(255)   NOT NULL,
    created_at       TIMESTAMP       DEFAULT SYSTIMESTAMP,
    last_login       TIMESTAMP,
    streak_count     NUMBER          DEFAULT 0,
    total_tasks_done NUMBER          DEFAULT 0,
    is_active        NUMBER(1)       DEFAULT 1
);

ALTER TABLE USERS ADD CONSTRAINT CHK_USERS_ACTIVE   CHECK (is_active IN (0,1));
ALTER TABLE USERS ADD CONSTRAINT UQ_USERS_EMAIL      UNIQUE (email);

COMMENT ON TABLE  USERS                IS 'Registered user accounts';
COMMENT ON COLUMN USERS.password_hash  IS 'bcrypt hash from Node.js - never store plain text';
COMMENT ON COLUMN USERS.streak_count   IS 'Updated by TRG_TASK_COMPLETE trigger';

-- ============================================================
-- TABLE 2: USER_INTERESTS
-- ============================================================
CREATE TABLE USER_INTERESTS (
    interest_id   NUMBER        DEFAULT SEQ_INTEREST_ID.NEXTVAL  PRIMARY KEY,
    user_id       NUMBER        NOT NULL,
    interest_name VARCHAR2(200) NOT NULL,
    skill_level   VARCHAR2(20)  NOT NULL,
    target_weeks  NUMBER        NOT NULL,
    depth_answers CLOB,
    created_at    TIMESTAMP     DEFAULT SYSTIMESTAMP,
    is_active     NUMBER(1)     DEFAULT 1
);

ALTER TABLE USER_INTERESTS ADD CONSTRAINT FK_INT_USER
    FOREIGN KEY (user_id) REFERENCES USERS(user_id) ON DELETE CASCADE;

ALTER TABLE USER_INTERESTS ADD CONSTRAINT CHK_INT_LEVEL
    CHECK (skill_level IN ('beginner','intermediate','advanced'));

ALTER TABLE USER_INTERESTS ADD CONSTRAINT CHK_INT_WEEKS
    CHECK (target_weeks BETWEEN 1 AND 520);

ALTER TABLE USER_INTERESTS ADD CONSTRAINT CHK_INT_ACTIVE
    CHECK (is_active IN (0,1));

CREATE INDEX IDX_INTERESTS_USER ON USER_INTERESTS(user_id);

-- ============================================================
-- TABLE 3: ROADMAPS
-- ============================================================
CREATE TABLE ROADMAPS (
    roadmap_id   NUMBER        DEFAULT SEQ_ROADMAP_ID.NEXTVAL  PRIMARY KEY,
    interest_id  NUMBER        NOT NULL,
    user_id      NUMBER        NOT NULL,
    roadmap_json CLOB          NOT NULL,
    ai_summary   VARCHAR2(500),
    total_weeks  NUMBER        NOT NULL,
    current_week NUMBER        DEFAULT 1,
    status       VARCHAR2(20)  DEFAULT 'active',
    created_at   TIMESTAMP     DEFAULT SYSTIMESTAMP,
    updated_at   TIMESTAMP     DEFAULT SYSTIMESTAMP
);

ALTER TABLE ROADMAPS ADD CONSTRAINT FK_RM_INTEREST
    FOREIGN KEY (interest_id) REFERENCES USER_INTERESTS(interest_id) ON DELETE CASCADE;

ALTER TABLE ROADMAPS ADD CONSTRAINT FK_RM_USER
    FOREIGN KEY (user_id) REFERENCES USERS(user_id) ON DELETE CASCADE;

ALTER TABLE ROADMAPS ADD CONSTRAINT CHK_RM_STATUS
    CHECK (status IN ('active','completed','paused'));

CREATE INDEX IDX_ROADMAPS_USER     ON ROADMAPS(user_id);
CREATE INDEX IDX_ROADMAPS_INTEREST ON ROADMAPS(interest_id);

-- ============================================================
-- TABLE 4: WEEKLY_TASKS
-- ============================================================
CREATE TABLE WEEKLY_TASKS (
    task_id          NUMBER         DEFAULT SEQ_TASK_ID.NEXTVAL  PRIMARY KEY,
    roadmap_id       NUMBER         NOT NULL,
    user_id          NUMBER         NOT NULL,
    week_number      NUMBER         NOT NULL,
    task_title       VARCHAR2(300)  NOT NULL,
    task_description VARCHAR2(1000),
    estimated_hours  NUMBER(4,1),
    is_completed     NUMBER(1)      DEFAULT 0,
    completed_at     TIMESTAMP,
    due_date         DATE,
    task_order       NUMBER         DEFAULT 1
);

ALTER TABLE WEEKLY_TASKS ADD CONSTRAINT FK_WT_ROADMAP
    FOREIGN KEY (roadmap_id) REFERENCES ROADMAPS(roadmap_id) ON DELETE CASCADE;

ALTER TABLE WEEKLY_TASKS ADD CONSTRAINT FK_WT_USER
    FOREIGN KEY (user_id) REFERENCES USERS(user_id) ON DELETE CASCADE;

ALTER TABLE WEEKLY_TASKS ADD CONSTRAINT CHK_WT_COMPLETED
    CHECK (is_completed IN (0,1));

CREATE INDEX IDX_TASKS_ROADMAP ON WEEKLY_TASKS(roadmap_id);
CREATE INDEX IDX_TASKS_USER    ON WEEKLY_TASKS(user_id);
CREATE INDEX IDX_TASKS_WEEK    ON WEEKLY_TASKS(roadmap_id, week_number);

-- ============================================================
-- TABLE 5: MONTHLY_MILESTONES
-- ============================================================
CREATE TABLE MONTHLY_MILESTONES (
    milestone_id    NUMBER        DEFAULT SEQ_MILESTONE_ID.NEXTVAL  PRIMARY KEY,
    roadmap_id      NUMBER        NOT NULL,
    user_id         NUMBER        NOT NULL,
    month_number    NUMBER        NOT NULL,
    milestone_title VARCHAR2(300) NOT NULL,
    milestone_desc  VARCHAR2(1000),
    is_achieved     NUMBER(1)     DEFAULT 0,
    achieved_at     TIMESTAMP,
    milestone_order NUMBER        DEFAULT 1
);

ALTER TABLE MONTHLY_MILESTONES ADD CONSTRAINT FK_MM_ROADMAP
    FOREIGN KEY (roadmap_id) REFERENCES ROADMAPS(roadmap_id) ON DELETE CASCADE;

ALTER TABLE MONTHLY_MILESTONES ADD CONSTRAINT FK_MM_USER
    FOREIGN KEY (user_id) REFERENCES USERS(user_id) ON DELETE CASCADE;

ALTER TABLE MONTHLY_MILESTONES ADD CONSTRAINT CHK_MM_ACHIEVED
    CHECK (is_achieved IN (0,1));

CREATE INDEX IDX_MILESTONES_ROADMAP ON MONTHLY_MILESTONES(roadmap_id);
CREATE INDEX IDX_MILESTONES_USER    ON MONTHLY_MILESTONES(user_id);

-- ============================================================
-- TABLE 6: PROGRESS_LOG (Audit trail)
-- ============================================================
CREATE TABLE PROGRESS_LOG (
    log_id      NUMBER        DEFAULT SEQ_LOG_ID.NEXTVAL  PRIMARY KEY,
    user_id     NUMBER        NOT NULL,
    roadmap_id  NUMBER,
    action_type VARCHAR2(50)  NOT NULL,
    reference_id NUMBER,
    old_value   VARCHAR2(500),
    new_value   VARCHAR2(500),
    log_message VARCHAR2(500),
    logged_at   TIMESTAMP     DEFAULT SYSTIMESTAMP
);

ALTER TABLE PROGRESS_LOG ADD CONSTRAINT FK_LOG_USER
    FOREIGN KEY (user_id) REFERENCES USERS(user_id) ON DELETE CASCADE;

ALTER TABLE PROGRESS_LOG ADD CONSTRAINT FK_LOG_ROADMAP
    FOREIGN KEY (roadmap_id) REFERENCES ROADMAPS(roadmap_id) ON DELETE SET NULL;

CREATE INDEX IDX_LOG_USER   ON PROGRESS_LOG(user_id);
CREATE INDEX IDX_LOG_ACTION ON PROGRESS_LOG(action_type);
CREATE INDEX IDX_LOG_DATE   ON PROGRESS_LOG(logged_at);

COMMIT;

-- Verify creation
SELECT table_name, num_rows
FROM   user_tables
WHERE  table_name IN ('USERS','USER_INTERESTS','ROADMAPS',
                      'WEEKLY_TASKS','MONTHLY_MILESTONES','PROGRESS_LOG')
ORDER BY table_name;
