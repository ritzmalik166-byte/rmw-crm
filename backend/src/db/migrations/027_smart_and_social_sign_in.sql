-- Sign in with Google / Microsoft / LinkedIn, and QR "smart sign-in" from a phone that is already signed in.
ALTER TABLE sessions MODIFY auth_method ENUM('PASSWORD','PASSWORD_OTP','OTP','GOOGLE','MICROSOFT','LINKEDIN','QR') NOT NULL;

-- Provider account linked to a CRM user the first time they use it (matched once by verified email, then by subject).
CREATE TABLE IF NOT EXISTS user_identities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  provider ENUM('GOOGLE','MICROSOFT','LINKEDIN') NOT NULL,
  subject VARCHAR(190) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(190) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_identity_subject (provider, subject),
  UNIQUE KEY uq_identity_user (user_id, provider),
  CONSTRAINT fk_identity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per QR code shown on a sign-in page. Only hashes of the QR token and of the browser's own secret are stored.
CREATE TABLE IF NOT EXISTS login_handoffs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  qr_hash CHAR(64) NOT NULL,
  poll_hash CHAR(64) NOT NULL,
  device_hash CHAR(64) NOT NULL,
  match_code CHAR(2) NOT NULL,
  status ENUM('PENDING','APPROVED','DENIED','USED') NOT NULL DEFAULT 'PENDING',
  user_id INT UNSIGNED NULL,
  device_name VARCHAR(190) NULL,
  browser VARCHAR(100) NULL,
  operating_system VARCHAR(100) NULL,
  ip_address VARCHAR(64) NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_handoff_qr (qr_hash),
  UNIQUE KEY uq_handoff_poll (poll_hash),
  KEY idx_handoff_expires (expires_at),
  CONSTRAINT fk_handoff_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
