-- WhatsApp messages to leads through AiSensy (API campaigns). The CRM decides who gets which approved template
-- and when; AiSensy delivers it. One row per message attempt.
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  lead_id BIGINT UNSIGNED NOT NULL,
  campaign_key VARCHAR(40) NOT NULL,         -- our id for the template (whatsapp_config.campaigns[].key)
  campaign_name VARCHAR(190) NOT NULL,       -- the AiSensy API campaign name used for the send
  trigger_type ENUM('NEW_LEAD','STATUS','MANUAL') NOT NULL,
  trigger_status VARCHAR(40) NULL,           -- lead status code for STATUS triggers
  status ENUM('QUEUED','SENDING','SENT','FAILED','SKIPPED','CANCELLED') NOT NULL DEFAULT 'QUEUED',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0, -- send attempts so far (temporary AiSensy errors are retried)
  scheduled_at DATETIME(3) NOT NULL,
  to_phone VARCHAR(20) NOT NULL,
  params JSON NULL,                          -- template values actually sent
  provider VARCHAR(30) NULL,                 -- aisensy | dry_run
  provider_message_id VARCHAR(120) NULL,     -- AiSensy submitted_message_id
  sent_at DATETIME(3) NULL,
  skip_reason VARCHAR(60) NULL,
  error VARCHAR(1000) NULL,
  error_code VARCHAR(40) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_wa_due (status, scheduled_at),
  KEY idx_wa_lead (lead_id, created_at),
  KEY idx_wa_phone_campaign (to_phone, campaign_key, created_at),
  CONSTRAINT fk_wa_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
  CONSTRAINT fk_wa_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Single-row settings (kept out of system_settings so the System settings page never overwrites it).
CREATE TABLE IF NOT EXISTS whatsapp_config (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY DEFAULT 1,
  config JSON NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_whatsapp_config_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The customer opted out of WhatsApp (replied STOP in AiSensy, or set by the team): nothing is sent again.
ALTER TABLE leads ADD COLUMN whatsapp_opt_out TINYINT(1) NOT NULL DEFAULT 0;

INSERT INTO permissions (code, group_name, description) VALUES
  ('whatsapp.send', 'whatsapp', 'See WhatsApp messages on leads they can see and send approved templates to them'),
  ('whatsapp.manage', 'whatsapp', 'Configure WhatsApp (AiSensy templates, automatic messages, on/off)')
ON DUPLICATE KEY UPDATE group_name = VALUES(group_name), description = VALUES(description);

-- Send: every role that can edit leads. Manage: Owner and Super Admin.
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT DISTINCT rp.role_id, p.id FROM role_permissions rp
JOIN permissions le ON le.id = rp.permission_id AND le.code = 'lead.edit'
JOIN permissions p ON p.code = 'whatsapp.send';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'whatsapp.manage'
WHERE r.code IN ('OWNER', 'SUPER_ADMIN');
