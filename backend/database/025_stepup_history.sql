-- Historical evidence only. No changes to users, wallets, subscriptions or lending.
CREATE TABLE IF NOT EXISTS duranki_stepup_batch (
 id CHAR(64) PRIMARY KEY, source_date VARCHAR(40) NOT NULL,
 manifest_sha256 CHAR(64) NOT NULL, counts_json LONGTEXT NOT NULL,
 created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE IF NOT EXISTS duranki_stepup_member (
 batch_id CHAR(64) NOT NULL, source_id VARCHAR(80) NOT NULL,
 current_user_id VARCHAR(200), identity_hash CHAR(64), display_name VARCHAR(220) NOT NULL,
 trader_member TINYINT NOT NULL, has_history TINYINT NOT NULL,
 summary_json LONGTEXT NOT NULL,
 PRIMARY KEY(batch_id,source_id), UNIQUE(batch_id,current_user_id),
 FOREIGN KEY(batch_id) REFERENCES duranki_stepup_batch(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE IF NOT EXISTS duranki_stepup_record (
 batch_id CHAR(64) NOT NULL, source_table VARCHAR(80) NOT NULL,
 source_id VARCHAR(80) NOT NULL, source_user_id VARCHAR(80),
 row_sha256 CHAR(64) NOT NULL, row_json LONGTEXT NOT NULL,
 PRIMARY KEY(batch_id,source_table,source_id),
 INDEX(batch_id,source_user_id),
 FOREIGN KEY(batch_id) REFERENCES duranki_stepup_batch(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
