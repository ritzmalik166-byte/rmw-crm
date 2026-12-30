-- Lead channels switched off for one user although their role includes them (Edit user → Lead access).
-- Kept apart from user_permissions so a denial can never be read as a grant.
CREATE TABLE IF NOT EXISTS user_permission_denials (
  user_id INT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  denied_by INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, permission_id),
  CONSTRAINT fk_user_permission_denials_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_permission_denials_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);
