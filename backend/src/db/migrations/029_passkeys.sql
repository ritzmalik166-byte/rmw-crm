-- Face ID / fingerprint / Touch ID / Windows Hello sign-in (passkeys). Only public keys are stored, never biometrics.
ALTER TABLE sessions MODIFY auth_method ENUM('PASSWORD','PASSWORD_OTP','OTP','GOOGLE','MICROSOFT','LINKEDIN','QR','APPLE','GITHUB','FACEBOOK','YAHOO','TWITTER','PASSKEY') NOT NULL;

CREATE TABLE IF NOT EXISTS user_passkeys (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  device_id INT UNSIGNED NULL,
  rp_id VARCHAR(190) NOT NULL,
  credential_hash CHAR(64) NOT NULL,
  credential_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter BIGINT UNSIGNED NOT NULL DEFAULT 0,
  transports VARCHAR(190) NULL,
  label VARCHAR(190) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_used_at DATETIME(3) NULL,
  UNIQUE KEY uq_passkey_credential (credential_hash),
  KEY idx_passkey_user (user_id),
  CONSTRAINT fk_passkey_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_passkey_device FOREIGN KEY (device_id) REFERENCES user_devices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per prompt; deleted when used, so an answer works once.
CREATE TABLE IF NOT EXISTS passkey_challenges (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  kind ENUM('REGISTER','LOGIN','APPROVE') NOT NULL,
  challenge VARCHAR(190) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY idx_passkey_challenge_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
