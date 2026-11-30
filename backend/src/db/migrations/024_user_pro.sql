-- Pro is now bought per user. Every account starts on Free; a paid user gets users.pro_until.
ALTER TABLE users ADD COLUMN pro_until DATETIME(3) NULL;
-- Which user a payment upgrades (NULL = company-wide purchase from Super Admin -> Plan & billing).
ALTER TABLE billing_payments ADD COLUMN user_id INT UNSIGNED NULL AFTER seats, ADD KEY idx_billing_user (user_id);
-- Reset everyone to Free: no company-wide Pro, no per-user device overrides.
UPDATE system_settings SET setting_value = '"FREE"' WHERE setting_key = 'billing.plan';
UPDATE system_settings SET setting_value = 'null' WHERE setting_key = 'billing.pro_until';
UPDATE users SET session_limit = NULL, pro_until = NULL;
