import { Router } from 'express';
import { z } from 'zod';
import { requirePermission as can, requireAnyPermission } from '../../middleware/auth.js';
import { validate } from '../../validators/common.js';
import { asyncHandler as h, ok } from '../../utils/http.js';
import { badRequest } from '../../utils/errors.js';
import * as svc from './whatsapp.service.js';

const id = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw badRequest('Invalid id'); return n; };

/* ---------- CRM (mounted inside /api/crm, already authenticated) ---------- */
export const whatsappCrmRouter = Router();
whatsappCrmRouter.get('/leads/:id/whatsapp', can('whatsapp.send'), h(async (req, res) => ok(res, await svc.listForLead(req, id(req.params.id)))));
whatsappCrmRouter.post('/leads/:id/whatsapp', can('whatsapp.send'), can('lead.edit'),
  validate(z.object({ campaignKey: z.string().trim().min(1).max(40) })),
  h(async (req, res) => ok(res, await svc.sendManual(req, id(req.params.id), req.body.campaignKey), 'WhatsApp message sent', 201)));
whatsappCrmRouter.put('/leads/:id/whatsapp/opt-out', can('whatsapp.send'), can('lead.edit'),
  validate(z.object({ optOut: z.boolean() })),
  h(async (req, res) => ok(res, await svc.setOptOut(req, id(req.params.id), req.body.optOut))));
whatsappCrmRouter.post('/whatsapp-messages/:id/cancel', can('whatsapp.send'), can('lead.edit'),
  h(async (req, res) => { await svc.cancelMessage(req, id(req.params.id)); ok(res, null, 'Message cancelled'); }));

/* ---------- Super Admin (mounted inside /api/super-admin) ---------- */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const configSchema = z.object({
  systemOn: z.boolean(),
  includeMetaClient: z.boolean(),
  windowStart: hhmm,
  windowEnd: hhmm,
  repeatHours: z.number().int().min(0).max(720),
  campaigns: z.array(z.object({
    key: z.string().trim().max(40).optional(),
    label: z.string().trim().min(1, 'Give each template a name').max(100),
    campaignName: z.string().trim().min(1, 'Enter the AiSensy campaign name').max(190).refine((v) => !v.includes('/'), 'AiSensy campaign names cannot contain "/"'),
    params: z.array(z.string().max(300)).max(20),
    mediaUrl: z.string().trim().max(1000).refine((v) => !v || v === '{project_image}' || /^https:\/\//i.test(v), 'Media URL must start with https:// (or be {project_image})').optional(),
    mediaFallbackUrl: z.string().trim().max(1000).refine((v) => !v || /^https:\/\//i.test(v), 'Fallback image URL must start with https://').optional(),
    mediaFilename: z.string().trim().max(190).optional(),
  })).max(50),
  rules: z.array(z.object({
    trigger: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{1,40}$/),
    website: z.string().trim().max(20),
    campaignKey: z.string().trim().min(1).max(40),
    delayMinutes: z.number().int().min(0).max(1440),
  })).max(100),
}).partial();

export const whatsappSuperAdminRouter = Router();
whatsappSuperAdminRouter.get('/whatsapp', requireAnyPermission('whatsapp.manage', 'settings.view'), h(async (_req, res) => ok(res, await svc.overview())));
whatsappSuperAdminRouter.put('/whatsapp', can('whatsapp.manage'), validate(configSchema), h(async (req, res) => ok(res, await svc.saveConfig(req.body, req.auth.user.id), 'WhatsApp settings saved')));
