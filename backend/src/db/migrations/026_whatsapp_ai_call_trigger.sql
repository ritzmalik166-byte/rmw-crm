-- WhatsApp messages can now be sent automatically after an AI call (lead not reached, interested, call back,
-- not interested). trigger_status holds the AI call trigger code, e.g. AI_CALL_NOT_REACHED.
ALTER TABLE whatsapp_messages
  MODIFY COLUMN trigger_type ENUM('NEW_LEAD','STATUS','MANUAL','AI_CALL') NOT NULL;
