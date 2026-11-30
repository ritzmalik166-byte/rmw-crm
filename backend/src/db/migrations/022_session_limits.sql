-- Longer, sliding sessions (users were being signed out after 12h idle / a fixed 7 days).
UPDATE system_settings SET setting_value = '10080' WHERE setting_key = 'auth.session_idle_minutes' AND setting_value IN ('720', '"720"');
UPDATE system_settings SET setting_value = '30' WHERE setting_key = 'auth.session_absolute_days' AND setting_value IN ('7', '"7"');

-- Concurrent device limit (1 on FREE, 4 on PRO). users.session_limit overrides the plan for one user.
INSERT IGNORE INTO system_settings (setting_key, setting_value) VALUES
  ('billing.plan', '"FREE"'), ('auth.max_sessions_free', '1'), ('auth.max_sessions_pro', '4');
ALTER TABLE users ADD COLUMN session_limit TINYINT UNSIGNED NULL;
-- Where a session was signed out because the account signed in elsewhere (shown on the old device).
ALTER TABLE sessions ADD COLUMN replaced_by_device VARCHAR(200) NULL AFTER revoked_by;
