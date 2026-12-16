CREATE TABLE IF NOT EXISTS tenants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  email VARCHAR(254) CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY users_email_unique (email),
  KEY users_tenant_idx (tenant_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS whatsapp_auth (
  tenant_id BIGINT UNSIGNED NOT NULL,
  encrypted_state MEDIUMTEXT NOT NULL,
  connection_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  recipient VARCHAR(16) NOT NULL,
  body TEXT NOT NULL,
  status ENUM('sent', 'failed') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY messages_tenant_created_idx (tenant_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS web_sessions (
  session_id VARCHAR(128) NOT NULL,
  expires BIGINT UNSIGNED NOT NULL,
  data MEDIUMTEXT NOT NULL,
  PRIMARY KEY (session_id),
  KEY web_sessions_expires_idx (expires)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS api_keys (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(80) NOT NULL,
  key_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  key_prefix VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMP NULL DEFAULT NULL,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY api_keys_hash_unique (key_hash),
  KEY api_keys_tenant_active_idx (tenant_id, revoked_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auto_reply_flows (
  tenant_id BIGINT UNSIGNED NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  trigger_mode ENUM('keywords', 'any_message') NOT NULL DEFAULT 'keywords',
  trigger_keywords JSON NOT NULL,
  fallback_text TEXT NOT NULL,
  menu_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tenant_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auto_reply_sessions (
  tenant_id BIGINT UNSIGNED NOT NULL,
  sender_jid VARCHAR(191) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  current_node_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (tenant_id, sender_jid),
  KEY auto_reply_sessions_expiry_idx (expires_at)
) ENGINE=InnoDB;
