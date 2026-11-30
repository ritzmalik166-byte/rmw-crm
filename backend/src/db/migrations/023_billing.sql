-- Razorpay payments for the Pro plan. One row per checkout order; PAID rows extend billing.pro_until.
CREATE TABLE IF NOT EXISTS billing_payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  razorpay_order_id VARCHAR(64) NOT NULL,
  razorpay_payment_id VARCHAR(64) NULL,
  plan VARCHAR(20) NOT NULL DEFAULT 'PRO',
  cycle ENUM('MONTHLY','ANNUAL') NOT NULL,
  seats INT UNSIGNED NOT NULL,
  amount_paise INT UNSIGNED NOT NULL,
  tax_paise INT UNSIGNED NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status ENUM('CREATED','PAID','FAILED') NOT NULL DEFAULT 'CREATED',
  period_start DATETIME(3) NULL,
  period_end DATETIME(3) NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  paid_at DATETIME(3) NULL,
  UNIQUE KEY uq_billing_order (razorpay_order_id),
  KEY idx_billing_status (status, created_at)
);
INSERT IGNORE INTO system_settings (setting_key, setting_value) VALUES
  ('billing.pro_until', 'null'), ('billing.seats', '0'),
  ('billing.pro_price_monthly', '599'), ('billing.pro_price_annual', '499');
