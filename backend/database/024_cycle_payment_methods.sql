-- Additive only: existing payments, subscriptions and balances are unchanged.
CREATE TABLE IF NOT EXISTS cycle_payment_method (
 id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(200) NOT NULL,
 merchant VARCHAR(200) NOT NULL, mode VARCHAR(20) NOT NULL,
 token TEXT, fingerprint CHAR(64) NOT NULL, brand VARCHAR(30) NOT NULL,
 last_four CHAR(4) NOT NULL, expiry VARCHAR(7) NOT NULL,
 state VARCHAR(30) NOT NULL, created_at VARCHAR(40) NOT NULL,
 UNIQUE(merchant,mode,fingerprint), INDEX(user_id,mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
CREATE TABLE IF NOT EXISTS cycle_card_setup (
 id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(200) NOT NULL,
 merchant VARCHAR(200) NOT NULL, mode VARCHAR(20) NOT NULL,
 client_key VARCHAR(100) NOT NULL, replace_id VARCHAR(36), method_id VARCHAR(36),
 state VARCHAR(30) NOT NULL, token TEXT, fingerprint CHAR(64),
 brand VARCHAR(30), last_four CHAR(4), expiry VARCHAR(7),
 consent_version VARCHAR(40) NOT NULL, created_at VARCHAR(40) NOT NULL, cancelled_at VARCHAR(40),
 UNIQUE(user_id,client_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
