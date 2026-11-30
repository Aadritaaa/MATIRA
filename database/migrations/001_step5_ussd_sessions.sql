-- =======================================================
-- Migration 001 (Step 5): add the USSD session log table.
-- Run this ONCE on a database created before Step 5:
--   mysql -u root < database/migrations/001_step5_ussd_sessions.sql
-- (A fresh install from schema.sql already includes it.)
-- =======================================================
USE matira_db;

CREATE TABLE IF NOT EXISTS ussd_sessions (
    session_id VARCHAR(64) PRIMARY KEY,
    phone_number VARCHAR(20) NOT NULL,
    user_id INT NULL,
    current_step VARCHAR(50) NOT NULL DEFAULT 'lang',
    session_data TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
