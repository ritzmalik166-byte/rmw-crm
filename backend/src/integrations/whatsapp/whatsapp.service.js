/**
 * WhatsApp messages to leads through AiSensy.
 *
 * Flow: an event (new lead, status change) matches a rule in the settings → a QUEUED row is written for the rule's
 * template → runWhatsappSweep() (every minute, with the follow-up sweep) sends due rows through AiSensy within
 * sending hours. "Send WhatsApp" on a lead sends straight away. Temporary AiSensy errors are retried; an opted-out
 * customer is marked on the lead and never messaged again.
 */
import { query, one } from '../../config/db.js';
import { logger } from '../../config/logger.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { audit } from '../../services/auditService.js';
import { loadVisibleLead } from '../../services/leadService.js';
import { notificationService } from '../../notifications/notificationService.js';
import * as aisensy from './aisensy.js';
import { projectImageFor } from './projectImage.js';
import {
  resolveConfig, rulesFor, leadVars, buildParams, plannedSendTime, inSendingWindow, nextWindowStart, retryDelayMinutes,
  toIndianMobileE164, TRIGGER_NEW_LEAD, PARAM_FIELDS, sourceAllowed, AI_CALL_TRIGGERS, isAiCallTrigger, PROJECT_IMAGE, pageLink,
} from './whatsapp.logic.js';

const SKIP_LABEL = {
  system_off: 'WhatsApp is switched off', lead_missing: 'Lead no longer exists', merged: 'Lead was merged into another',
  junk: 'Lead is marked junk / test', opted_out: 'Customer opted out of WhatsApp', invalid_phone: 'No valid Indian mobile number',
  sent_recently: 'This template was already sent to this number recently', campaign_removed: 'The template was removed from the settings',
  meta_client_off: 'WhatsApp is only for website and app leads (Meta and client leads are switched off)',
  no_image: 'No project image was found for this lead and the template has no fallback image',
};
const MAX_ATTEMPTS = 3;

/* ---------------- Config ---------------- */
let cfgCache = null;
let cfgAt = 0;
export async function getConfig() {
  if (cfgCache && Date.now() - cfgAt < 30_000) return cfgCache;
  const row = await one('SELECT config FROM whatsapp_config WHERE id = 1');
  const stored = row ? (typeof row.config === 'string' ? JSON.parse(row.config) : row.config) : null;
  cfgCache = resolveConfig(stored); cfgAt = Date.now();
  return cfgCache;
}

export async function saveConfig(input, userId) {
  const cfg = resolveConfig({ ...(await getConfig()), ...input });
  if (input.rules && cfg.rules.length !== input.rules.length) throw badRequest('Every automatic message must use a template from the list, with a valid trigger and website.');
  if (input.campaigns && cfg.campaigns.length !== input.campaigns.length) throw badRequest('Each template needs a unique name and an AiSensy campaign name without "/".');
  if (cfg.systemOn && !aisensy.isConfigured()) throw badRequest('AiSensy is not set up on the server yet (missing AISENSY_API_KEY). Add it to the backend .env first.');
  await query(
    'INSERT INTO whatsapp_config (id, config, updated_by) VALUES (1, ?, ?) ON DUPLICATE KEY UPDATE config = VALUES(config), updated_by = VALUES(updated_by)',
    [JSON.stringify(cfg), userId],
  );
  cfgCache = null;
  await audit('WHATSAPP_CONFIG_UPDATED', { actorId: userId, entityType: 'whatsapp_config', entityId: 1, meta: { systemOn: cfg.systemOn, includeMetaClient: cfg.includeMetaClient, campaigns: cfg.campaigns.length, rules: cfg.rules.length } });
  return cfg;
}

/* ---------------- Eligibility ---------------- */
function loadLead(leadId) {
  return one(
    `SELECT l.*, w.code AS website_code, w.name AS website_name, w.domain AS website_domain, s.code AS status_code,
            la.landing_page
     FROM leads l JOIN websites w ON w.id = l.website_id JOIN lead_statuses s ON s.id = l.status_id
     LEFT JOIN lead_attributions la ON la.lead_id = l.id WHERE l.id = ?`, [leadId],
  );
}

/** The header media for this lead: a fixed file, or the lead's project image (else the fallback image). */
async function mediaFor(campaign, lead) {
  if (!campaign.mediaUrl) return null;
  if (campaign.mediaUrl !== PROJECT_IMAGE) return { url: campaign.mediaUrl, filename: campaign.mediaFilename };
  const url = (await projectImageFor(pageLink(lead), lead.website_domain)) || campaign.mediaFallbackUrl;
  return url ? { url, filename: campaign.mediaFilename || 'project.jpg' } : null;
}

/** Why this lead must not get a message now (a SKIP_LABEL key), or null when it can. */
async function ineligibility(lead, cfg, { campaignKey, manual = false, excludeId = 0 } = {}) {
  if (!cfg.systemOn) return 'system_off';
  if (!lead) return 'lead_missing';
  if (!sourceAllowed(cfg, lead.source_type)) return 'meta_client_off';
  if (lead.whatsapp_opt_out) return 'opted_out';
  if (!toIndianMobileE164(lead.phone)) return 'invalid_phone';
  if (lead.merged_into_lead_id) return 'merged';
  if (!manual && lead.junk_reason) return 'junk';
  if (!manual && campaignKey && cfg.repeatHours > 0) {
    const recent = await one(
      `SELECT 1 AS hit FROM whatsapp_messages WHERE to_phone = ? AND campaign_key = ? AND status IN ('SENT','SENDING') AND id <> ?
         AND created_at > NOW(3) - INTERVAL ? HOUR LIMIT 1`,
      [toIndianMobileE164(lead.phone), campaignKey, excludeId, cfg.repeatHours],
    );
    if (recent) return 'sent_recently';
  }
  return null;
}

/* ---------------- Queueing automatic messages ---------------- */
async function queueRules(leadId, trigger, userId = null) {
  const cfg = await getConfig();
  if (!cfg.systemOn) return [];
  const lead = await loadLead(leadId);
  if (!lead) return [];
  const ids = [];
  for (const rule of rulesFor(cfg, trigger, lead.website_code)) {
    if (await ineligibility(lead, cfg, { campaignKey: rule.campaignKey })) continue;
    const pending = await one("SELECT 1 AS hit FROM whatsapp_messages WHERE lead_id = ? AND campaign_key = ? AND status = 'QUEUED' LIMIT 1", [leadId, rule.campaignKey]);
    if (pending) continue;
    const r = await query(
      `INSERT INTO whatsapp_messages (lead_id, campaign_key, campaign_name, trigger_type, trigger_status, status, scheduled_at, to_phone, created_by)
       VALUES (?, ?, ?, ?, ?, 'QUEUED', ?, ?, ?)`,
      [leadId, rule.campaignKey, rule.campaign.campaignName,
        trigger === TRIGGER_NEW_LEAD ? 'NEW_LEAD' : isAiCallTrigger(trigger) ? 'AI_CALL' : 'STATUS', trigger === TRIGGER_NEW_LEAD ? null : trigger,
        plannedSendTime(new Date(), cfg, rule.delayMinutes), toIndianMobileE164(lead.phone), userId],
    );
    ids.push(r.insertId);
  }
  if (ids.length) setImmediate(() => runWhatsappSweep().catch((e) => logger.error({ err: e.message }, 'WhatsApp send failed')));
  return ids;
}

/** Called right after a new lead is stored. Never throws: a WhatsApp problem must not break lead intake. */
export async function queueForNewLead(leadId) {
  try { return await queueRules(leadId, TRIGGER_NEW_LEAD); } catch (err) {
    logger.error({ leadId, err: err.message }, 'WhatsApp queueing for new lead failed');
    return [];
  }
}

/** Called after a salesperson changes a lead's status. Never throws. */
export async function queueForStatusChange(leadId, statusCode, userId) {
  try { return await queueRules(leadId, String(statusCode).toUpperCase(), userId); } catch (err) {
    logger.error({ leadId, statusCode, err: err.message }, 'WhatsApp queueing for status change failed');
    return [];
  }
}

/** Called by the AI calling agent after a lead's call is over (see aiCallTrigger). Never throws. */
export async function queueForAiCall(leadId, trigger) {
  if (!isAiCallTrigger(trigger)) return [];
  try { return await queueRules(leadId, trigger); } catch (err) {
    logger.error({ leadId, trigger, err: err.message }, 'WhatsApp queueing after AI call failed');
    return [];
  }
}

/* ---------------- Manual send from the lead page ---------------- */
export async function sendManual(req, leadId, campaignKey) {
  await loadVisibleLead(req, leadId);
  const cfg = await getConfig();
  if (!cfg.systemOn) throw badRequest('WhatsApp is switched off. A Super Admin can turn it on in Super Admin → WhatsApp.', 'WHATSAPP_OFF');
  if (!aisensy.isConfigured()) throw badRequest('AiSensy is not set up on the server yet.', 'WHATSAPP_NOT_CONFIGURED');
  const campaign = cfg.campaigns.find((c) => c.key === campaignKey);
  if (!campaign) throw badRequest('Unknown WhatsApp template');
  const lead = await loadLead(leadId);
  const reason = await ineligibility(lead, cfg, { manual: true });
  if (reason) throw badRequest(`Can't send WhatsApp to this lead: ${SKIP_LABEL[reason].toLowerCase()}.`, 'WHATSAPP_NOT_ALLOWED');
  const r = await query(
    `INSERT INTO whatsapp_messages (lead_id, campaign_key, campaign_name, trigger_type, status, scheduled_at, to_phone, created_by)
     VALUES (?, ?, ?, 'MANUAL', 'QUEUED', NOW(3), ?, ?)`,
    [leadId, campaign.key, campaign.campaignName, toIndianMobileE164(lead.phone), req.auth.user.id],
  );
  await claimAndSend(r.insertId);
  const row = await one('SELECT * FROM whatsapp_messages WHERE id = ?', [r.insertId]);
  if (row.status === 'FAILED' || row.status === 'SKIPPED') throw badRequest(`WhatsApp not sent: ${row.error || SKIP_LABEL[row.skip_reason] || 'unknown error'}`, 'WHATSAPP_SEND_FAILED');
  return publicRow(row);
}

export async function setOptOut(req, leadId, optOut) {
  await loadVisibleLead(req, leadId);
  await query('UPDATE leads SET whatsapp_opt_out = ? WHERE id = ?', [optOut ? 1 : 0, leadId]);
  if (optOut) await query("UPDATE whatsapp_messages SET status = 'CANCELLED', skip_reason = 'opted_out' WHERE lead_id = ? AND status = 'QUEUED'", [leadId]);
  await query('INSERT INTO lead_activities (lead_id, user_id, type, meta) VALUES (?, ?, ?, ?)', [leadId, req.auth.user.id, optOut ? 'WHATSAPP_OPT_OUT' : 'WHATSAPP_OPT_IN', JSON.stringify({ by: 'user' })]);
  return { optOut: Boolean(optOut) };
}

export async function cancelMessage(req, messageId) {
  const m = await one('SELECT id, lead_id FROM whatsapp_messages WHERE id = ?', [messageId]);
  if (!m) throw notFound('Message not found');
  await loadVisibleLead(req, m.lead_id);
  const r = await query("UPDATE whatsapp_messages SET status = 'CANCELLED', skip_reason = 'cancelled_by_user' WHERE id = ? AND status = 'QUEUED'", [messageId]);
  if (!r.affectedRows) throw badRequest('Only a message that has not been sent yet can be cancelled.');
}

/* ---------------- Sweep: send due messages ---------------- */
let sweeping = false;
export async function runWhatsappSweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    // A send interrupted mid-way (server restart) is unknown: mark it failed rather than risk a duplicate.
    await query("UPDATE whatsapp_messages SET status = 'FAILED', error = 'Sending was interrupted; check AiSensy before resending' WHERE status = 'SENDING' AND updated_at < NOW(3) - INTERVAL 10 MINUTE");
    const due = await query("SELECT id FROM whatsapp_messages WHERE status = 'QUEUED' AND scheduled_at <= NOW(3) ORDER BY scheduled_at LIMIT 50");
    for (const { id } of due) {
      try { await claimAndSend(id); } catch (err) { logger.error({ messageId: id, err: err.message }, 'WhatsApp send failed'); }
    }
    if (due.length) logger.info({ messages: due.length }, 'WhatsApp sweep');
  } finally { sweeping = false; }
}

async function claimAndSend(messageId) {
  const claimed = await query("UPDATE whatsapp_messages SET status = 'SENDING', attempts = attempts + 1 WHERE id = ? AND status = 'QUEUED'", [messageId]);
  if (!claimed.affectedRows) return;
  const msg = await one('SELECT * FROM whatsapp_messages WHERE id = ?', [messageId]);
  const cfg = await getConfig();
  const manual = msg.trigger_type === 'MANUAL';
  const lead = await loadLead(msg.lead_id);
  const skip = async (reason) => query("UPDATE whatsapp_messages SET status = 'SKIPPED', skip_reason = ? WHERE id = ?", [reason, messageId]);

  const reason = await ineligibility(lead, cfg, { manual, campaignKey: msg.campaign_key, excludeId: messageId });
  if (reason) return skip(reason);
  const campaign = cfg.campaigns.find((c) => c.key === msg.campaign_key);
  if (!campaign) return skip('campaign_removed');
  const now = new Date();
  if (!manual && !inSendingWindow(now, cfg)) {
    await query("UPDATE whatsapp_messages SET status = 'QUEUED', attempts = attempts - 1, scheduled_at = ? WHERE id = ?", [nextWindowStart(now, cfg.windowStart), messageId]);
    return undefined;
  }

  const advisor = lead.assigned_user_id ? await one('SELECT full_name, mobile FROM users WHERE id = ?', [lead.assigned_user_id]) : null;
  const params = buildParams(campaign, leadVars(lead, advisor));
  const media = await mediaFor(campaign, lead);
  if (campaign.mediaUrl && !media) return skip('no_image');
  await query('UPDATE whatsapp_messages SET params = ?, provider = ?, campaign_name = ? WHERE id = ?', [JSON.stringify(params), aisensy.providerId(), campaign.campaignName, messageId]);
  try {
    const { messageId: providerId } = await aisensy.sendTemplate({
      campaignName: campaign.campaignName,
      destination: msg.to_phone,
      userName: lead.name || 'Customer',
      templateParams: params,
      source: `RMW CRM · ${lead.website_code}`,
      media,
    });
    await query("UPDATE whatsapp_messages SET status = 'SENT', provider_message_id = ?, sent_at = NOW(3), error = NULL, error_code = NULL WHERE id = ?", [providerId, messageId]);
    await query("INSERT INTO lead_activities (lead_id, user_id, type, meta) VALUES (?, ?, 'WHATSAPP_SENT', ?)",
      [lead.id, manual ? msg.created_by : null, JSON.stringify({ messageId, template: campaign.label, trigger: msg.trigger_type, status: msg.trigger_status, dryRun: aisensy.isDryRun() || undefined })]);
    return undefined;
  } catch (err) {
    return handleSendError(msg, lead, campaign, err);
  }
}

async function handleSendError(msg, lead, campaign, err) {
  const error = String(err.message || 'Send failed').slice(0, 1000);
  const code = err.code || 'ERROR';
  if (err.optOut) {
    await query('UPDATE leads SET whatsapp_opt_out = 1 WHERE id = ?', [lead.id]);
    await query("UPDATE whatsapp_messages SET status = 'SKIPPED', skip_reason = 'opted_out', error = ?, error_code = ? WHERE id = ?", [error, code, msg.id]);
    await query("UPDATE whatsapp_messages SET status = 'CANCELLED', skip_reason = 'opted_out' WHERE lead_id = ? AND status = 'QUEUED'", [lead.id]);
    await query("INSERT INTO lead_activities (lead_id, type, meta) VALUES (?, 'WHATSAPP_OPT_OUT', ?)", [lead.id, JSON.stringify({ by: 'aisensy' })]);
    return;
  }
  const wait = err.retry && msg.trigger_type !== 'MANUAL' ? retryDelayMinutes(msg.attempts, MAX_ATTEMPTS) : null;
  if (wait !== null) {
    await query("UPDATE whatsapp_messages SET status = 'QUEUED', scheduled_at = NOW(3) + INTERVAL ? MINUTE, error = ?, error_code = ? WHERE id = ?", [wait, error, code, msg.id]);
    logger.warn({ messageId: msg.id, code, retryInMinutes: wait, traceId: err.traceId }, 'WhatsApp send failed; will retry');
    return;
  }
  await query("UPDATE whatsapp_messages SET status = 'FAILED', error = ?, error_code = ? WHERE id = ?", [error, code, msg.id]);
  await query("INSERT INTO lead_activities (lead_id, user_id, type, meta) VALUES (?, ?, 'WHATSAPP_FAILED', ?)",
    [lead.id, msg.trigger_type === 'MANUAL' ? msg.created_by : null, JSON.stringify({ messageId: msg.id, template: campaign.label, error: error.slice(0, 200) })]);
  logger.error({ messageId: msg.id, code, traceId: err.traceId, err: error }, 'WhatsApp send failed');
  // Account-level problems (bad key, no credits, campaign not live) affect every send: tell the admins once a day.
  if (['HTTP_401', 'HTTP_402', 'HTTP_403', 'HTTP_406'].includes(code)) await alertAdmins(code, error);
}

let lastAlert = { code: null, at: 0 };
async function alertAdmins(code, error) {
  if (lastAlert.code === code && Date.now() - lastAlert.at < 24 * 3600_000) return;
  lastAlert = { code, at: Date.now() };
  const admins = await query(
    `SELECT DISTINCT ur.user_id FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id AND p.code = 'whatsapp.manage' JOIN users u ON u.id = ur.user_id AND u.status = 'ACTIVE'`,
  );
  await notificationService.notifyMany(admins.map((a) => a.user_id), {
    type: 'WHATSAPP_ERROR', title: 'WhatsApp messages are failing', body: error.slice(0, 300), link: '/super-admin/whatsapp', data: { code },
  });
}

/* ---------------- Reads ---------------- */
const parseJson = (v) => (typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);
function publicRow(m) {
  return {
    id: m.id, lead_id: m.lead_id, campaign_key: m.campaign_key, campaign_name: m.campaign_name, trigger_type: m.trigger_type,
    trigger_status: m.trigger_status, status: m.status, attempts: m.attempts, scheduled_at: m.scheduled_at, sent_at: m.sent_at,
    params: parseJson(m.params) || [], provider: m.provider, skip_reason: m.skip_reason, skip_label: SKIP_LABEL[m.skip_reason] || null,
    error: m.error, created_by_name: m.created_by_name || null, created_at: m.created_at,
  };
}

export async function listForLead(req, leadId) {
  const lead = await loadVisibleLead(req, leadId);
  const cfg = await getConfig();
  const rows = await query(
    'SELECT m.*, u.full_name AS created_by_name FROM whatsapp_messages m LEFT JOIN users u ON u.id = m.created_by WHERE m.lead_id = ? ORDER BY m.id DESC LIMIT 50', [leadId],
  );
  const labels = Object.fromEntries(cfg.campaigns.map((c) => [c.key, c.label]));
  return {
    messages: rows.map((m) => ({ ...publicRow(m), template_label: labels[m.campaign_key] || m.campaign_name })),
    templates: cfg.campaigns.map((c) => ({ key: c.key, label: c.label, params: c.params })),
    optOut: Boolean(lead.whatsapp_opt_out),
    sourceBlocked: !sourceAllowed(cfg, lead.source_type),
    hasValidPhone: Boolean(toIndianMobileE164(lead.phone)),
    canSend: cfg.systemOn && aisensy.isConfigured(),
    dryRun: aisensy.isDryRun(),
  };
}

/** Small summary for the WhatsApp card on the Integrations page (no message contents). */
export async function integrationStatus() {
  const cfg = await getConfig();
  const configured = aisensy.isConfigured();
  const row = await one("SELECT COUNT(*) n, MAX(sent_at) last_sent FROM whatsapp_messages WHERE status = 'SENT' AND created_at > NOW(3) - INTERVAL 30 DAY");
  return {
    state: !configured ? 'NOT_CONFIGURED' : cfg.systemOn && cfg.campaigns.length ? 'CONNECTED' : 'SETUP_REQUIRED',
    provider: 'AiSensy',
    configured,
    missingConfig: aisensy.missingConfig(),
    dryRun: aisensy.isDryRun(),
    systemOn: cfg.systemOn,
    templates: cfg.campaigns.length,
    automations: cfg.rules.length,
    sent30d: Number(row?.n || 0),
    lastSentAt: row?.last_sent || null,
  };
}

export async function overview() {
  const cfg = await getConfig();
  const [stats, recent, statuses, websites] = await Promise.all([
    query("SELECT status, trigger_type, COUNT(*) n FROM whatsapp_messages WHERE created_at > NOW(3) - INTERVAL 30 DAY GROUP BY status, trigger_type"),
    query(
      `SELECT m.*, l.name AS lead_name, w.code AS website_code FROM whatsapp_messages m JOIN leads l ON l.id = m.lead_id
       JOIN websites w ON w.id = l.website_id ORDER BY m.id DESC LIMIT 30`,
    ),
    query('SELECT code, name FROM lead_statuses WHERE is_active = 1 ORDER BY sort_order'),
    query('SELECT code, name FROM websites WHERE is_active = 1 ORDER BY id'),
  ]);
  return {
    config: cfg,
    statuses, websites,
    aiCallTriggers: Object.entries(AI_CALL_TRIGGERS).map(([code, label]) => ({ code, label })),
    provider: { configured: aisensy.isConfigured(), missing: aisensy.missingConfig(), dryRun: aisensy.isDryRun() },
    fields: PARAM_FIELDS,
    stats: stats.map((s) => ({ status: s.status, trigger: s.trigger_type, count: Number(s.n) })),
    recent: recent.map((m) => ({ ...publicRow(m), lead_name: m.lead_name, website_code: m.website_code })),
  };
}
