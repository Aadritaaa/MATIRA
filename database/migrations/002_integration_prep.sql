-- =======================================================
-- Migration 002 (integration prep). Run ONCE on a database created before it:
--   mysql -u root < database/migrations/002_integration_prep.sql
-- (A fresh install from schema.sql + seed.sql already includes all of this.)
-- Safe to run more than once.
-- =======================================================
USE matira_db;

-- 1. Buyers can cancel a request: keep the row with status 'cancelled' instead of deleting it
ALTER TABLE purchase_requests
    MODIFY status ENUM('pending', 'under_review', 'accepted', 'rejected', 'countered', 'converted', 'cancelled')
    NOT NULL DEFAULT 'pending';

-- 2. Remove duplicate reference prices left by running seed.sql more than once
--    (keeps the oldest row of each commodity + region)
DELETE pr1 FROM price_references pr1
JOIN price_references pr2
  ON pr1.commodity_name = pr2.commodity_name
 AND pr1.market_region = pr2.market_region
 AND pr1.id > pr2.id;

-- 3. Stop duplicates from coming back (only adds the key if it is missing)
SET @has_key := (SELECT COUNT(*) FROM information_schema.statistics
                 WHERE table_schema = DATABASE() AND table_name = 'price_references'
                   AND index_name = 'uq_commodity_region');
SET @sql := IF(@has_key = 0,
    'ALTER TABLE price_references ADD UNIQUE KEY uq_commodity_region (commodity_name, market_region)',
    'SELECT ''uq_commodity_region already exists''');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 4. Onion is a vegetable, not a spice
UPDATE price_references SET category_id = 1 WHERE commodity_name = 'Onion';
