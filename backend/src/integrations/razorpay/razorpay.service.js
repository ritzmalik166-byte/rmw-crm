import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { query, one, transaction } from '../../config/db.js';
import { settingsService } from '../../services/settingsService.js';
import { audit } from '../../services/auditService.js';
import { logger } from '../../config/logger.js';
import { AppError, badRequest } from '../../utils/errors.js';

const API = 'https://api.razorpay.com/v1';
const GST_RATE = 0.18;
const CYCLE_MONTHS = { MONTHLY: 1, ANNUAL: 12 };

export const isRazorpayConfigured = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

const hmac = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');
function safeEqualStr(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function rzp(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    logger.warn({ status: res.status, error: json?.error }, 'Razorpay API error');
    throw new AppError(json?.error?.description || 'Razorpay request failed', { status: 502, errorCode: 'RAZORPAY_ERROR' });
  }
  return json;
}

/** Pro is active when the plan is PRO and the paid period (if any) has not ended. PRO set by hand with no end date stays active. */
export async function isProActive() {
  const [plan, until] = await Promise.all([settingsService.get('billing.plan'), settingsService.get('billing.pro_until')]);
  if (plan !== 'PRO') return false;
  return !until || new Date(until) > new Date();
}

/** True when this user has their own paid Pro, or the company bought Pro for everyone. */
export async function isUserPro(user) {
  if (user?.pro_until && new Date(user.pro_until) > new Date()) return true;
  return isProActive();
}

async function quote(cycle, seats) {
  if (!CYCLE_MONTHS[cycle]) throw badRequest('Choose monthly or annual billing');
  const n = Number(seats);
  if (!Number.isInteger(n) || n < 1 || n > 1000) throw badRequest('Seats must be between 1 and 1000');
  const perUserMonth = Number(await settingsService.get(cycle === 'ANNUAL' ? 'billing.pro_price_annual' : 'billing.pro_price_monthly'));
  const months = CYCLE_MONTHS[cycle];
  const subtotal = Math.round(perUserMonth * n * months * 100); // paise
  const tax = Math.round(subtotal * GST_RATE);
  return { cycle, seats: n, months, perUserMonth, subtotalPaise: subtotal, taxPaise: tax, totalPaise: subtotal + tax };
}

/** Marks an order paid exactly once and extends Pro from today or from the current end date, whichever is later. */
async function activate(orderId, paymentId, req) {
  const result = await transaction(async (conn) => {
    const [[row]] = await conn.query('SELECT * FROM billing_payments WHERE razorpay_order_id = ? FOR UPDATE', [orderId]);
    if (!row) throw badRequest('Unknown order', 'ORDER_NOT_FOUND');
    if (row.status === 'PAID') return { row, already: true };
    let currentUntil;
    if (row.user_id) {
      const [[u]] = await conn.query('SELECT pro_until FROM users WHERE id = ? FOR UPDATE', [row.user_id]);
      currentUntil = u?.pro_until;
    } else {
      currentUntil = await settingsService.get('billing.pro_until');
    }
    const start = currentUntil && new Date(currentUntil) > new Date() ? new Date(currentUntil) : new Date();
    const end = new Date(start);
    end.setMonth(end.getMonth() + CYCLE_MONTHS[row.cycle]);
    await conn.query(
      "UPDATE billing_payments SET status = 'PAID', razorpay_payment_id = ?, paid_at = NOW(3), period_start = ?, period_end = ? WHERE id = ?",
      [paymentId, start, end, row.id],
    );
    if (row.user_id) await conn.query('UPDATE users SET pro_until = ? WHERE id = ?', [end, row.user_id]);
    return { row: { ...row, period_end: end }, already: false };
  });
  const { row } = result;
  if (!result.already && row.user_id) {
    await audit('USER_UPDATED', { actorId: row.user_id, entityType: 'user', entityId: row.user_id, req, meta: { event: 'PRO_ACTIVATED', orderId, paymentId, until: row.period_end } });
  } else if (!result.already) {
    await settingsService.set('billing.plan', 'PRO', row.created_by);
    await settingsService.set('billing.pro_until', new Date(row.period_end).toISOString(), row.created_by);
    await settingsService.set('billing.seats', row.seats, row.created_by);
    await audit('SETTINGS_CHANGED', { actorId: row.created_by, entityType: 'billing', entityId: row.id, req, meta: { event: 'PRO_ACTIVATED', orderId, paymentId, until: row.period_end } });
  }
  return row;
}

export const razorpayService = {
  async overview() {
    const s = await settingsService.all();
    const [{ users }] = await query("SELECT COUNT(*) users FROM users WHERE status = 'ACTIVE'");
    const payments = await query(
      'SELECT id, razorpay_order_id, razorpay_payment_id, cycle, seats, amount_paise, tax_paise, status, period_end, created_at, paid_at FROM billing_payments WHERE user_id IS NULL ORDER BY id DESC LIMIT 50',
    );
    return {
      configured: isRazorpayConfigured(),
      plan: s['billing.plan'],
      proActive: await isProActive(),
      proUntil: s['billing.pro_until'],
      seats: s['billing.seats'],
      activeUsers: users,
      prices: { MONTHLY: s['billing.pro_price_monthly'], ANNUAL: s['billing.pro_price_annual'] },
      gstRate: GST_RATE,
      payments,
    };
  },

  /** forSelf: a user buying Pro for their own account (1 seat). Otherwise a company-wide purchase by a Super Admin. */
  async createOrder(req, { cycle, seats, forSelf = false }) {
    if (!isRazorpayConfigured()) throw new AppError('Razorpay is not configured on the server', { status: 503, errorCode: 'RAZORPAY_NOT_CONFIGURED' });
    const q = await quote(cycle, forSelf ? 1 : seats);
    const beneficiary = forSelf ? req.auth.user.id : null;
    const order = await rzp('/orders', {
      amount: q.totalPaise,
      currency: 'INR',
      receipt: `pro_${Date.now()}`,
      notes: { plan: 'PRO', cycle: q.cycle, seats: String(q.seats), user_id: beneficiary ? String(beneficiary) : 'company' },
    });
    await query(
      'INSERT INTO billing_payments (razorpay_order_id, cycle, seats, user_id, amount_paise, tax_paise, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [order.id, q.cycle, q.seats, beneficiary, q.totalPaise, q.taxPaise, req.auth.user.id],
    );
    const u = req.auth.user;
    return { orderId: order.id, amount: q.totalPaise, currency: 'INR', keyId: env.RAZORPAY_KEY_ID, quote: q, prefill: { name: u.full_name, email: u.email, contact: u.mobile } };
  },

  /** Checkout success callback from the browser. The signature proves Razorpay produced this payment for this order. */
  async verify(req, { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature }) {
    if (!orderId || !paymentId || !safeEqualStr(hmac(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature)) {
      if (orderId) await query("UPDATE billing_payments SET status = 'FAILED' WHERE razorpay_order_id = ? AND status = 'CREATED'", [orderId]);
      throw badRequest('Payment could not be verified', 'PAYMENT_SIGNATURE_INVALID');
    }
    const row = await activate(orderId, paymentId, req);
    return { proUntil: row.period_end };
  },

  /** Plan status and prices for the signed-in user's own "Get Pro" page. */
  async myPlan(req) {
    const user = await one('SELECT id, pro_until FROM users WHERE id = ?', [req.auth.user.id]);
    const s = await settingsService.all();
    const ownActive = Boolean(user?.pro_until && new Date(user.pro_until) > new Date());
    const companyPro = await isProActive();
    const payments = await query(
      'SELECT id, razorpay_payment_id, cycle, amount_paise, status, period_end, created_at, paid_at FROM billing_payments WHERE user_id = ? ORDER BY id DESC LIMIT 20',
      [req.auth.user.id],
    );
    return {
      configured: isRazorpayConfigured(),
      pro: ownActive || companyPro,
      proUntil: ownActive ? user.pro_until : null,
      viaCompany: !ownActive && companyPro,
      devices: { free: s['auth.max_sessions_free'], pro: s['auth.max_sessions_pro'] },
      prices: { MONTHLY: s['billing.pro_price_monthly'], ANNUAL: s['billing.pro_price_annual'] },
      gstRate: GST_RATE,
      payments,
    };
  },

  /** Server-to-server webhook: activates Pro even if the browser closed before the verify call. */
  async webhook(req) {
    if (!env.RAZORPAY_WEBHOOK_SECRET) throw new AppError('Webhook secret not set', { status: 503, errorCode: 'RAZORPAY_NOT_CONFIGURED' });
    if (!safeEqualStr(hmac(env.RAZORPAY_WEBHOOK_SECRET, req.rawBody || ''), req.get('x-razorpay-signature'))) {
      throw new AppError('Invalid signature', { status: 401, errorCode: 'BAD_SIGNATURE' });
    }
    const { event, payload } = req.body || {};
    const payment = payload?.payment?.entity;
    if (!payment?.order_id) return;
    const known = await one('SELECT id FROM billing_payments WHERE razorpay_order_id = ?', [payment.order_id]);
    if (!known) return; // not one of our Pro orders
    if (event === 'payment.captured' || event === 'order.paid') await activate(payment.order_id, payment.id, req);
    else if (event === 'payment.failed') await query("UPDATE billing_payments SET status = 'FAILED' WHERE razorpay_order_id = ? AND status = 'CREATED'", [payment.order_id]);
  },
};
