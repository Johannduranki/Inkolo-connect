-- Additive, opt-in read-only consolidation. Never rewrites accounts or history.
CREATE TABLE IF NOT EXISTS duranki_account_identity_link (
 secondary_user_id VARCHAR(200) PRIMARY KEY,
 primary_user_id VARCHAR(200) NOT NULL UNIQUE,
 primary_identity_hash CHAR(64) NOT NULL,
 secondary_identity_hash CHAR(64) NOT NULL,
 primary_source_id VARCHAR(80) NOT NULL,
 secondary_source_id VARCHAR(80) NOT NULL,
 source_batch_id CHAR(64) NOT NULL,
 collections_disabled TINYINT NOT NULL DEFAULT 1,
 created_by VARCHAR(200) NOT NULL,
 reason VARCHAR(500) NOT NULL,
 created_at VARCHAR(40) NOT NULL,
 CHECK(primary_user_id <> secondary_user_id),
 CHECK(primary_source_id <> secondary_source_id),
 CHECK(collections_disabled=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
