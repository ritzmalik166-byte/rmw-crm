import { query, one } from '../config/db.js';
import { leadVisibilitySql, websiteScope } from '../middleware/scope.js';
import { parseBound } from '../utils/dateRange.js';
import { channelSql } from './leadService.js';
import { LEAD_SOURCE_TYPES } from '../config/leadSources.js';

function range(f) {
  const to = parseBound(f.to, true) || new Date();
  const from = parseBound(f.from) || new Date(to.getTime() - 30 * 86400_000);
  return { from, to };
}

function scopeSql(req, f) {
  const vis = leadVisibilitySql(req);
  const { from, to } = range(f);
  const where = [vis.sql, 'l.merged_into_lead_id IS NULL', 'l.junk_reason IS NULL', "(LOWER(COALESCE(l.form_type, '')) <> 'career' AND COALESCE(l.junk_reason, '') <> 'career')", 'COALESCE(l.external_created_at, l.created_at) BETWEEN ? AND ?'];
  const params = [...vis.params, from, to];
  if (f.websiteId) { websiteScope(req, f.websiteId); where.push('l.website_id = ?'); params.push(Number(f.websiteId)); }
  return { where: where.join(' AND '), params, from, to };
}

export const analyticsService = {
  async overview(req, f) {
    const { where, params, from, to } = scopeSql(req, f);
    const base = 'FROM leads l JOIN lead_statuses s ON s.id = l.status_id JOIN websites w ON w.id = l.website_id LEFT JOIN lead_attributions a ON a.lead_id = l.id';
    const [totals, byWebsite, byStatus, bySource, byCampaign, byDay, byUser] = await Promise.all([
      one(`SELECT COUNT(*) total, SUM(s.is_conversion) converted, SUM(l.assigned_user_id IS NULL) unassigned, SUM(s.code = 'NEW') new_leads ${base} WHERE ${where}`, params),
      query(`SELECT w.code, w.name, COUNT(*) total, SUM(s.is_conversion) converted ${base} WHERE ${where} GROUP BY w.id ORDER BY w.id`, params),
      query(`SELECT s.code, s.name, s.color, COUNT(*) total ${base} WHERE ${where} GROUP BY s.id ORDER BY s.sort_order`, params),
      query(`SELECT COALESCE(a.source, 'unknown') source, COALESCE(a.medium, '') medium, COUNT(*) total, SUM(s.is_conversion) converted ${base} WHERE ${where} GROUP BY 1, 2 ORDER BY total DESC LIMIT 15`, params),
      query(`SELECT COALESCE(a.campaign, a.utm_campaign) campaign, COUNT(*) total, SUM(s.is_conversion) converted ${base} WHERE ${where} AND COALESCE(a.campaign, a.utm_campaign) IS NOT NULL GROUP BY 1 ORDER BY total DESC LIMIT 15`, params),
      query(`SELECT DATE(COALESCE(l.external_created_at, l.created_at)) day, w.code, COUNT(*) total ${base} WHERE ${where} GROUP BY 1, 2 ORDER BY 1`, params),
      query(`SELECT u.id, u.full_name, COUNT(*) total, SUM(s.is_conversion) converted, SUM(s.is_closed = 0) open_leads
             ${base} JOIN users u ON u.id = l.assigned_user_id WHERE ${where} GROUP BY u.id ORDER BY total DESC LIMIT 20`, params),
    ]);
    const total = Number(totals.total || 0);
    const converted = Number(totals.converted || 0);
    return {
      range: { from, to },
      totals: { total, converted, unassigned: Number(totals.unassigned || 0), newLeads: Number(totals.new_leads || 0), conversionRate: total ? +(converted / total * 100).toFixed(1) : 0 },
      byWebsite, byStatus, bySource, byCampaign, byDay, byUser,
    };
  },

  /**
   * Charts on the CRM dashboard. Same visibility as the lead lists (own leads unless lead.view_all), and channels the
   * user has no permission for are left out. Filters: website, channel, owner. One day is split by hour, longer by day (IST).
   */
  async dashboardCharts(req, f) {
    const p = req.auth.ctx.permissions;
    const { META, LANDING_PAGE, META_FORM } = LEAD_SOURCE_TYPES;
    const RECEIVED = 'COALESCE(l.external_created_at, l.created_at)';
    const LOCAL = `CONVERT_TZ(${RECEIVED}, '+00:00', '+05:30')`;
    const base = 'FROM leads l JOIN lead_statuses s ON s.id = l.status_id JOIN websites w ON w.id = l.website_id';
    const { from, to } = f.range;
    const vis = leadVisibilitySql(req);
    const where = [vis.sql, 'l.merged_into_lead_id IS NULL', 'l.junk_reason IS NULL', "LOWER(COALESCE(l.form_type, '')) <> 'career'"];
    const args = [...vis.params];
    if (f.websiteId) { websiteScope(req, f.websiteId); where.push('l.website_id = ?'); args.push(f.websiteId); }
    const ch = channelSql(f.channel);
    if (ch.sql) { where.push(ch.sql); args.push(...ch.params); }
    const hidden = [...(p.has('lead.channel.meta') ? [] : [META]), ...(p.has('lead.channel.client') ? [] : [LANDING_PAGE, META_FORM])];
    if (hidden.length) { where.push("COALESCE(l.source_type, '') NOT IN (?)"); args.push(hidden); }
    if (f.ownerId && p.has('lead.view_all')) {
      if (f.ownerId === 'unassigned') where.push('l.assigned_user_id IS NULL');
      else { where.push('l.assigned_user_id = ?'); args.push(f.ownerId); }
    }
    const W = `${where.join(' AND ')} AND ${RECEIVED} BETWEEN ? AND ?`;
    const now = [...args, from, to];
    const len = to.getTime() - from.getTime() + 1;
    const before = [...args, new Date(from.getTime() - len), new Date(from.getTime() - 1)];
    const hourly = len <= 86_400_000;
    const totalsSql = `SELECT COUNT(*) total, SUM(s.is_conversion) converted, SUM(l.assigned_user_id IS NULL) unassigned, SUM(s.code = 'NEW') new_leads ${base} WHERE ${W}`;
    const channelCase = "CASE WHEN l.source_type = ? THEN 'meta' WHEN l.source_type IN (?, ?) THEN 'client' ELSE 'website' END";

    const [cur, prev, series, byStatus, byWebsite, byOwner, heat] = await Promise.all([
      one(totalsSql, now),
      one(totalsSql, before),
      query(`SELECT DATE_FORMAT(${LOCAL}, '${hourly ? '%Y-%m-%dT%H' : '%Y-%m-%d'}') bucket, ${channelCase} channel, COUNT(*) total, SUM(s.is_conversion) converted ${base} WHERE ${W} GROUP BY 1, 2`, [META, LANDING_PAGE, META_FORM, ...now]),
      query(`SELECT s.id, s.name, s.color, COUNT(*) total ${base} WHERE ${W} GROUP BY s.id, s.name, s.color, s.sort_order ORDER BY s.sort_order`, now),
      query(`SELECT w.id, w.code, w.name, COUNT(*) total, SUM(s.is_conversion) converted ${base} WHERE ${W} GROUP BY w.id, w.code, w.name ORDER BY total DESC`, now),
      p.has('lead.view_all') ? query(`SELECT u.id, u.full_name name, COUNT(*) total, SUM(s.is_conversion) converted ${base} JOIN users u ON u.id = l.assigned_user_id WHERE ${W} GROUP BY u.id, u.full_name ORDER BY total DESC LIMIT 8`, now) : [],
      query(`SELECT WEEKDAY(${LOCAL}) dow, FLOOR(HOUR(${LOCAL}) / 3) slot, COUNT(*) total ${base} WHERE ${W} GROUP BY 1, 2`, now),
    ]);

    const nums = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Number(v || 0)]));
    const rows = (list) => list.map((r) => ({ ...r, total: Number(r.total), ...(r.converted === undefined ? {} : { converted: Number(r.converted || 0) }) }));
    // Every hour / day in the range gets a point, so quiet days show as zero instead of disappearing.
    const step = hourly ? 3_600_000 : 86_400_000;
    const points = new Map();
    for (let t = from.getTime(); t <= Math.min(to.getTime(), Date.now()); t += step) {
      const key = new Date(t + 330 * 60_000).toISOString().slice(0, hourly ? 13 : 10);
      points.set(key, { bucket: key, website: 0, meta: 0, client: 0, total: 0, converted: 0 });
    }
    for (const r of series) {
      const pt = points.get(r.bucket);
      if (!pt) continue;
      pt[r.channel] = Number(r.total); pt.total += Number(r.total); pt.converted += Number(r.converted || 0);
    }
    return { range: { from, to, hourly }, totals: nums(cur), previous: nums(prev), series: [...points.values()], byStatus: rows(byStatus), byWebsite: rows(byWebsite), byOwner: rows(byOwner), heat: heat.map(nums) };
  },

  /** Personal / team dashboard numbers. */
  async myDashboard(req, r) {
    const uid = req.auth.user.id;
    const [mine, fu, recent] = await Promise.all([
      one(`SELECT COUNT(*) total, SUM(s.code = 'NEW') new_leads, SUM(s.is_conversion) converted,
             SUM(s.is_conversion AND l.converted_at > NOW(3) - INTERVAL 30 DAY) converted_30d
           FROM leads l JOIN lead_statuses s ON s.id = l.status_id WHERE l.assigned_user_id = ? AND l.merged_into_lead_id IS NULL AND (LOWER(COALESCE(l.form_type, '')) <> 'career' AND COALESCE(l.junk_reason, '') <> 'career') AND l.junk_reason IS NULL AND COALESCE(l.external_created_at, l.created_at) BETWEEN ? AND ?`, [uid, r.from, r.to]),
      one(`SELECT SUM(status IN ('UPCOMING','OVERDUE') AND due_at < UTC_DATE() + INTERVAL 1 DAY AND due_at >= UTC_DATE()) today,
             SUM(status = 'OVERDUE' OR (status = 'UPCOMING' AND due_at < NOW(3))) overdue, SUM(status = 'UPCOMING') upcoming
           FROM lead_followups WHERE user_id = ?`, [uid]),
      query(`SELECT l.id, l.external_lead_id, l.name, l.interest, w.code website_code, s.name status_name, s.color status_color, l.created_at, l.external_created_at, l.phone, l.assigned_user_id,
               l.source_type, l.form_name, l.page_id, (SELECT ma.name FROM meta_assets ma WHERE ma.asset_type = 'PAGE' AND ma.external_id = l.page_id ORDER BY ma.id DESC LIMIT 1) AS page_name,
               (SELECT at.source FROM lead_attributions at WHERE at.lead_id = l.id LIMIT 1) AS source
             FROM leads l JOIN websites w ON w.id = l.website_id JOIN lead_statuses s ON s.id = l.status_id
             WHERE l.assigned_user_id = ? AND l.merged_into_lead_id IS NULL AND (LOWER(COALESCE(l.form_type, '')) <> 'career' AND COALESCE(l.junk_reason, '') <> 'career') AND l.junk_reason IS NULL AND COALESCE(l.external_created_at, l.created_at) BETWEEN ? AND ? ORDER BY COALESCE(l.external_created_at, l.created_at) DESC LIMIT 20`, [uid, r.from, r.to]),
    ]);
    const num = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Number(v || 0)]));
    return { leads: num(mine), followups: num(fu), recent };
  },

  async teamDashboard(req, r) {
    const ids = req.auth.ctx.websiteIds.length ? req.auth.ctx.websiteIds : [0];
    const [t, fu, perf] = await Promise.all([
      one(`SELECT COUNT(*) total, SUM(l.assigned_user_id IS NULL) unassigned, SUM(s.code = 'NEW') new_leads,
             SUM(s.is_conversion AND l.converted_at > NOW(3) - INTERVAL 30 DAY) converted_30d
           FROM leads l JOIN lead_statuses s ON s.id = l.status_id WHERE l.website_id IN (?) AND l.merged_into_lead_id IS NULL AND (LOWER(COALESCE(l.form_type, '')) <> 'career' AND COALESCE(l.junk_reason, '') <> 'career') AND l.junk_reason IS NULL AND COALESCE(l.external_created_at, l.created_at) BETWEEN ? AND ?`, [ids, r.from, r.to]),
      one(`SELECT SUM(f.status IN ('UPCOMING','OVERDUE') AND f.due_at < UTC_DATE() + INTERVAL 1 DAY) due_today,
             SUM(f.status = 'OVERDUE' OR (f.status = 'UPCOMING' AND f.due_at < NOW(3))) overdue
           FROM lead_followups f JOIN leads l ON l.id = f.lead_id WHERE l.website_id IN (?)`, [ids]),
      query(`SELECT u.id, u.full_name, COUNT(l.id) assigned, SUM(s.is_conversion) converted, SUM(s.is_closed = 0) open_leads
             FROM users u JOIN leads l ON l.assigned_user_id = u.id JOIN lead_statuses s ON s.id = l.status_id
             WHERE l.website_id IN (?) AND l.merged_into_lead_id IS NULL AND (LOWER(COALESCE(l.form_type, '')) <> 'career' AND COALESCE(l.junk_reason, '') <> 'career') AND l.junk_reason IS NULL AND COALESCE(l.external_created_at, l.created_at) BETWEEN ? AND ? GROUP BY u.id ORDER BY assigned DESC LIMIT 15`, [ids, r.from, r.to]),
    ]);
    const num = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Number(v || 0)]));
    return { leads: num(t), followups: num(fu), teamPerformance: perf };
  },

  recentActivity: (req) => query(
    `SELECT a.id, a.type, a.created_at, a.lead_id, l.name AS lead_name, l.external_lead_id, u.full_name AS actor
     FROM lead_activities a JOIN leads l ON l.id = a.lead_id LEFT JOIN users u ON u.id = a.user_id
     WHERE l.website_id IN (?) ORDER BY a.id DESC LIMIT 20`, [req.auth.ctx.websiteIds.length ? req.auth.ctx.websiteIds : [0]],
  ),
};
