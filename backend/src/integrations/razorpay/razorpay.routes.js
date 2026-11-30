import express, { Router } from 'express';
import { razorpayService } from './razorpay.service.js';
import { authenticate, requireArea, requirePermission as can } from '../../middleware/auth.js';
import { asyncHandler as h, ok } from '../../utils/http.js';

/** /api/integrations/razorpay/webhook: Razorpay posts payment events here. Raw body kept for the signature check. */
export const razorpayPublicRouter = Router();
razorpayPublicRouter.post(
  '/webhook',
  express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }),
  h(async (req, res) => { await razorpayService.webhook(req); res.json({ ok: true }); }),
);

/** /api/billing: any signed-in user buys Pro for their own account. */
export const myBillingRouter = Router();
myBillingRouter.use(authenticate);
myBillingRouter.get('/me', h(async (req, res) => ok(res, await razorpayService.myPlan(req))));
myBillingRouter.post('/order', h(async (req, res) => ok(res, await razorpayService.createOrder(req, { cycle: req.body?.cycle, forSelf: true }))));
myBillingRouter.post('/verify', h(async (req, res) => ok(res, await razorpayService.verify(req, req.body || {}), 'Pro activated on your account')));

/** Mounted on /api/super-admin: plan status, checkout order and payment verification. */
export const billingRouter = Router();
billingRouter.use('/billing', authenticate, requireArea('super_admin'));
billingRouter.get('/billing', can('settings.view'), h(async (_req, res) => ok(res, await razorpayService.overview())));
billingRouter.post('/billing/order', can('settings.manage'), h(async (req, res) => ok(res, await razorpayService.createOrder(req, { cycle: req.body?.cycle, seats: req.body?.seats }))));
billingRouter.post('/billing/verify', can('settings.manage'), h(async (req, res) => ok(res, await razorpayService.verify(req, req.body || {}), 'Pro plan activated')));
