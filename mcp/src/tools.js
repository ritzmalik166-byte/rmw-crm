import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { crm } from './crmClient.js';

const id = z.number().int().positive();
const optId = id.optional();
const page = { page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(100).optional() };
const isoDate = z.string().describe('ISO date or datetime, e.g. 2026-12-01 or 2026-12-01T10:00:00+05:30');
const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const userStatus = z.enum(['PENDING_APPROVAL', 'ACTIVE', 'DISABLED', 'SUSPENDED', 'REJECTED', 'BLOCKED']);

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DANGER = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

/** Pulls path params out of the args; everything else becomes query (GET) or body (other methods). */
function split(args, pathKeys) {
  const rest = { ...args };
  for (const key of pathKeys) delete rest[key];
  return rest;
}

/**
 * Tool table: [name, title, description, hints, inputShape, method, pathBuilder, pathKeys].
 * Every call goes through the CRM API, so the CRM's own permission checks and audit log still apply.
 */
const TOOLS = [
  // ---------- Overview ----------
  ['crm_dashboard', 'Dashboard', 'Owner dashboard: lead totals, today/this week, status breakdown, team performance.', READ, {}, 'GET', () => '/crm/dashboard'],
  ['crm_lookups', 'Lookups', 'Reference data needed by other tools: websites, lead statuses (ids), users, sources. Call this first to resolve names to ids.', READ, {}, 'GET', () => '/crm/lookups'],
  ['crm_pipelines', 'Pipelines', 'Lead counts per pipeline (mpf, ct, ctmpl, rmw, career, general).', READ, {}, 'GET', () => '/crm/pipelines'],
  ['crm_trend', 'Lead trend', 'Daily lead trend for charts.', READ, {}, 'GET', () => '/crm/trend'],
  ['crm_analytics', 'Analytics', 'Lead analytics (sources, conversion, users) for a website and date range.', READ,
    { websiteId: optId, from: isoDate.optional(), to: isoDate.optional() }, 'GET', () => '/admin/analytics'],
  ['crm_system_health', 'System health', 'Backend, database, queue and integration health.', READ, {}, 'GET', () => '/super-admin/system-health'],
  ['crm_live_users', 'Live users', 'Who is online now, their page, device and last action (Owner only).', READ, {}, 'GET', () => '/super-admin/presence'],

  // ---------- Leads ----------
  ['crm_list_leads', 'List leads', 'Search and filter leads. Returns a page of leads with total count.', READ, {
    ...page,
    search: z.string().max(100).optional().describe('Name, phone, email or message text'),
    websiteId: optId, statusId: optId,
    source: z.string().optional(), campaign: z.string().optional(),
    channel: z.enum(['meta', 'website', 'client']).optional(),
    assignedUserId: z.union([z.literal('me'), z.literal('unassigned'), id]).optional(),
    from: isoDate.optional(), to: isoDate.optional(),
    duplicates: z.boolean().optional(),
    junk: z.enum(['hide', 'only', 'all']).optional(),
    pipeline: z.enum(['mpf', 'ct', 'ctmpl', 'rmw', 'career', 'general']).optional(),
    interest: z.string().optional(), clientName: z.string().optional(),
    sort: z.enum(['created_at', 'received_at', 'updated_at', 'name', 'status', 'website']).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
  }, 'GET', () => '/crm/leads'],
  ['crm_get_lead', 'Get lead', 'Full lead details with notes, follow-ups, assignment history and activity.', READ, { leadId: id }, 'GET', (a) => `/crm/leads/${a.leadId}`, ['leadId']],
  ['crm_export_leads', 'Export leads (CSV)', 'Export leads matching the same filters as crm_list_leads as CSV text.', READ, {
    search: z.string().optional(), websiteId: optId, statusId: optId, from: isoDate.optional(), to: isoDate.optional(),
    pipeline: z.enum(['mpf', 'ct', 'ctmpl', 'rmw', 'career', 'general']).optional(),
  }, 'GET', () => '/crm/leads/export'],
  ['crm_create_lead', 'Create lead', 'Create a lead manually.', WRITE, {
    websiteId: id, name: z.string().min(1).max(150), phone: z.string().max(40).optional(), email: z.string().email().optional(),
    location: z.string().optional(), interest: z.string().optional(), message: z.string().max(20000).optional(),
    source: z.string().max(100).optional(), medium: z.string().max(100).optional(), campaign: z.string().optional(),
  }, 'POST', () => '/crm/leads'],
  ['crm_update_lead', 'Update lead', 'Edit lead details or change its status (statusId from crm_lookups).', WRITE, {
    leadId: id, name: z.string().max(150).optional(), phone: z.string().max(40).optional(), email: z.string().email().optional(),
    location: z.string().optional(), interest: z.string().optional(), message: z.string().max(20000).optional(), statusId: optId,
  }, 'PATCH', (a) => `/crm/leads/${a.leadId}`, ['leadId']],
  ['crm_delete_lead', 'Delete lead', 'Permanently delete a lead. Confirm with the user first.', DANGER, { leadId: id }, 'DELETE', (a) => `/crm/leads/${a.leadId}`, ['leadId']],
  ['crm_assign_lead', 'Assign lead', 'Assign or reassign a lead to a user (userId null to unassign).', WRITE, {
    leadId: id, userId: id.nullable(), reason: z.string().max(500).optional(),
    grantAccess: z.boolean().optional().describe('Also give the user access to the lead\'s website if missing'),
  }, 'POST', (a) => `/crm/leads/${a.leadId}/assign`, ['leadId']],
  ['crm_bulk_update_leads', 'Bulk update leads', 'Assign or change status of up to 200 leads at once.', WRITE, {
    ids: z.array(id).min(1).max(200), action: z.enum(['assign', 'status']),
    userId: id.nullable().optional(), statusId: optId, reason: z.string().max(500).optional(), grantAccess: z.boolean().optional(),
  }, 'POST', () => '/crm/leads/bulk'],
  ['crm_add_note', 'Add note', 'Add a note to a lead.', WRITE, { leadId: id, body: z.string().min(1).max(5000) }, 'POST', (a) => `/crm/leads/${a.leadId}/notes`, ['leadId']],
  ['crm_resolve_duplicate', 'Resolve duplicate', 'Merge a duplicate lead into a primary lead, or keep them separate.', DANGER, {
    leadId: id, action: z.enum(['MERGE', 'KEEP_SEPARATE']), primaryLeadId: optId,
  }, 'POST', (a) => `/crm/duplicates/${a.leadId}/resolve`, ['leadId']],
  ['crm_pending_acknowledgements', 'Pending acknowledgements', 'Leads assigned but not yet acknowledged.', READ, {}, 'GET', () => '/crm/assignments/pending'],

  // ---------- Follow-ups ----------
  ['crm_list_followups', 'List follow-ups', 'Follow-ups across the team (scope all) or own.', READ, {
    ...page, scope: z.enum(['mine', 'all']).optional(), status: z.enum(['UPCOMING', 'COMPLETED', 'OVERDUE', 'today']).optional(),
  }, 'GET', () => '/crm/followups'],
  ['crm_add_followup', 'Schedule follow-up', 'Schedule a follow-up on a lead, optionally for another user.', WRITE, {
    leadId: id, dueAt: z.string().datetime({ offset: true }).describe('e.g. 2026-12-05T11:00:00+05:30'),
    notes: z.string().max(5000).optional(), priority: priority.optional(), userId: optId,
  }, 'POST', (a) => `/crm/leads/${a.leadId}/followups`, ['leadId']],
  ['crm_update_followup', 'Update follow-up', 'Reschedule, complete or cancel a follow-up.', WRITE, {
    followupId: id, dueAt: z.string().datetime({ offset: true }).optional(), notes: z.string().max(5000).optional(),
    priority: priority.optional(), status: z.enum(['UPCOMING', 'COMPLETED', 'CANCELLED']).optional(),
  }, 'PATCH', (a) => `/crm/followups/${a.followupId}`, ['followupId']],

  // ---------- AI calling ----------
  ['crm_lead_ai_calls', 'Lead AI calls', 'AI calls made to a lead, with transcripts.', READ, { leadId: id }, 'GET', (a) => `/crm/leads/${a.leadId}/ai-calls`, ['leadId']],
  ['crm_request_ai_call', 'Call lead with AI', 'Ask the AI calling agent to call a lead now. This phones a real person — confirm first.', DANGER, { leadId: id }, 'POST', (a) => `/crm/leads/${a.leadId}/ai-calls`, ['leadId']],
  ['crm_cancel_ai_call', 'Cancel AI call', 'Cancel a scheduled AI call.', WRITE, { callId: id }, 'POST', (a) => `/crm/ai-calls/${a.callId}/cancel`, ['callId']],
  ['crm_ai_calling_overview', 'AI calling overview', 'AI calling agent configuration and stats.', READ, {}, 'GET', () => '/super-admin/ai-calling'],

  // ---------- Users & access ----------
  ['crm_list_users', 'List users', 'Team members with role, status and website access.', READ, {
    ...page, search: z.string().max(100).optional(), status: userStatus.optional(), roleCode: z.string().optional(), websiteId: optId,
  }, 'GET', () => '/admin/users'],
  ['crm_get_user', 'Get user', 'One user with roles, teams, websites and permissions.', READ, { userId: id }, 'GET', (a) => `/admin/users/${a.userId}`, ['userId']],
  ['crm_create_user', 'Create user', 'Create an active user account. roleId from crm_list_roles.', WRITE, {
    fullName: z.string().min(2).max(150), email: z.string().email(), mobile: z.string(), password: z.string().min(8),
    roleId: id, departmentId: optId, teamIds: z.array(id).optional(), websiteIds: z.array(id).optional(),
  }, 'POST', () => '/admin/users'],
  ['crm_update_user', 'Update user', 'Change a user\'s name, role, department, teams, websites, extra lead-channel access, or reset password.', WRITE, {
    userId: id, fullName: z.string().min(2).max(150).optional(), roleId: optId, departmentId: optId,
    teamIds: z.array(id).optional(), websiteIds: z.array(id).optional(), newPassword: z.string().min(8).optional(),
    extraPermissions: z.array(z.enum(['lead.channel.client', 'lead.channel.meta'])).optional(),
  }, 'PATCH', (a) => `/admin/users/${a.userId}`, ['userId']],
  ['crm_set_user_status', 'Set user status', 'Activate, disable, suspend or block a user (signs them out). Confirm first.', DANGER, {
    userId: id, status: z.enum(['ACTIVE', 'DISABLED', 'SUSPENDED', 'BLOCKED']), reason: z.string().max(500).optional(),
  }, 'POST', (a) => `/admin/users/${a.userId}/status`, ['userId']],
  ['crm_list_registration_requests', 'Registration requests', 'Sign-up requests waiting for approval.', READ, { ...page }, 'GET', () => '/admin/user-requests'],
  ['crm_approve_registration', 'Approve registration', 'Approve a sign-up with a role and website access.', WRITE, {
    requestId: id, roleId: id, departmentId: optId, teamIds: z.array(id).optional(), websiteIds: z.array(id).min(1),
  }, 'POST', (a) => `/super-admin/user-requests/${a.requestId}/approve`, ['requestId']],
  ['crm_reject_registration', 'Reject registration', 'Reject a sign-up request.', DANGER, { requestId: id, reason: z.string().max(500).optional() },
    'POST', (a) => `/super-admin/user-requests/${a.requestId}/reject`, ['requestId']],
  ['crm_list_roles', 'List roles', 'Roles with level and permissions.', READ, {}, 'GET', () => '/admin/roles'],
  ['crm_list_permissions', 'List permissions', 'Permission catalogue.', READ, {}, 'GET', () => '/super-admin/permissions'],
  ['crm_create_role', 'Create role', 'Create a custom role (code in UPPER_SNAKE_CASE, level 1–99).', WRITE, {
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,49}$/), name: z.string().min(2).max(100), description: z.string().optional(),
    level: z.number().int().min(1).max(99), permissionCodes: z.array(z.string()).optional(),
  }, 'POST', () => '/super-admin/roles'],
  ['crm_set_role_permissions', 'Set role permissions', 'Replace a role\'s permission list.', DANGER, { roleId: id, permissionCodes: z.array(z.string()) },
    'PUT', (a) => `/super-admin/roles/${a.roleId}/permissions`, ['roleId']],

  // ---------- Organisation ----------
  ['crm_list_departments', 'List departments', 'Departments.', READ, {}, 'GET', () => '/admin/departments'],
  ['crm_create_department', 'Create department', 'Create a department.', WRITE, { name: z.string().min(2).max(100), description: z.string().optional() }, 'POST', () => '/admin/departments'],
  ['crm_update_department', 'Update department', 'Rename, describe or deactivate a department.', WRITE, {
    departmentId: id, name: z.string().min(2).max(100).optional(), description: z.string().optional(), isActive: z.boolean().optional(),
  }, 'PATCH', (a) => `/admin/departments/${a.departmentId}`, ['departmentId']],
  ['crm_delete_department', 'Delete department', 'Delete a department.', DANGER, { departmentId: id }, 'DELETE', (a) => `/admin/departments/${a.departmentId}`, ['departmentId']],
  ['crm_list_teams', 'List teams', 'Teams.', READ, {}, 'GET', () => '/admin/teams'],
  ['crm_team_members', 'Team members', 'Members of a team.', READ, { teamId: id }, 'GET', (a) => `/admin/teams/${a.teamId}/members`, ['teamId']],
  ['crm_create_team', 'Create team', 'Create a team in a department.', WRITE, {
    name: z.string().min(2).max(100), departmentId: id, websiteId: optId, description: z.string().optional(),
  }, 'POST', () => '/admin/teams'],
  ['crm_update_team', 'Update team', 'Edit or deactivate a team.', WRITE, {
    teamId: id, name: z.string().min(2).max(100).optional(), departmentId: optId, websiteId: optId, description: z.string().optional(), isActive: z.boolean().optional(),
  }, 'PATCH', (a) => `/admin/teams/${a.teamId}`, ['teamId']],
  ['crm_set_team_members', 'Set team members', 'Replace a team\'s member list.', DANGER, {
    teamId: id, members: z.array(z.object({ userId: id, isLead: z.boolean().optional() })).max(500),
  }, 'PUT', (a) => `/admin/teams/${a.teamId}/members`, ['teamId']],
  ['crm_delete_team', 'Delete team', 'Delete a team.', DANGER, { teamId: id }, 'DELETE', (a) => `/admin/teams/${a.teamId}`, ['teamId']],
  ['crm_list_websites', 'List websites', 'Websites / brands whose leads the CRM receives.', READ, {}, 'GET', () => '/admin/websites'],
  ['crm_update_website', 'Update website', 'Rename, change domain or activate/deactivate a website.', WRITE, {
    websiteId: id, name: z.string().max(100).optional(), domain: z.string().optional(), isActive: z.boolean().optional(),
  }, 'PATCH', (a) => `/super-admin/websites/${a.websiteId}`, ['websiteId']],

  // ---------- Lead configuration ----------
  ['crm_create_lead_status', 'Create lead status', 'Add a pipeline status (code in UPPER_SNAKE_CASE).', WRITE, {
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), name: z.string().min(1).max(80), color: z.string().max(20).optional(),
    sortOrder: z.number().int().optional(), isConversion: z.boolean().optional(), isClosed: z.boolean().optional(),
  }, 'POST', () => '/admin/lead-statuses'],
  ['crm_update_lead_status', 'Update lead status', 'Edit, reorder, deactivate or make default a lead status.', WRITE, {
    statusId: id, name: z.string().max(80).optional(), color: z.string().max(20).optional(), sortOrder: z.number().int().optional(),
    isConversion: z.boolean().optional(), isClosed: z.boolean().optional(), isActive: z.boolean().optional(), isDefault: z.boolean().optional(),
  }, 'PATCH', (a) => `/admin/lead-statuses/${a.statusId}`, ['statusId']],

  // ---------- Integrations ----------
  ['crm_list_integrations', 'List integrations', 'Lead integrations per website and their health.', READ, {}, 'GET', () => '/admin/integrations'],
  ['crm_integration_events', 'Integration events', 'Recent integration events and failures.', READ, { ...page }, 'GET', () => '/admin/integrations/events'],
  ['crm_update_integration', 'Update integration', 'Enable/disable an integration or require signatures.', WRITE, {
    integrationId: id, isActive: z.boolean().optional(), requireSignature: z.boolean().optional(),
  }, 'PATCH', (a) => `/super-admin/integrations/${a.integrationId}`, ['integrationId']],
  ['crm_sync_integration', 'Sync integration now', 'Pull the latest leads from an integration now.', WRITE, { integrationId: id }, 'POST', (a) => `/super-admin/integrations/${a.integrationId}/sync`, ['integrationId']],
  ['crm_retry_integration_event', 'Retry integration event', 'Retry a failed integration event.', WRITE, { eventId: id }, 'POST', (a) => `/super-admin/integrations/events/${a.eventId}/retry`, ['eventId']],

  // ---------- Settings, security, notifications ----------
  ['crm_get_settings', 'Get settings', 'All system settings (assignment rules, session limits, notifications, etc.).', READ, {}, 'GET', () => '/admin/settings'],
  ['crm_update_settings', 'Update settings', 'Change system settings. Pass only the keys to change, e.g. {"auth.session_idle_minutes": 1440}.', DANGER, {
    settings: z.record(z.any()),
  }, 'PUT', () => '/super-admin/settings'],
  ['crm_audit_logs', 'Activity log', 'Audit trail of who did what.', READ, {
    ...page, category: z.string().optional(), action: z.string().optional(), actorId: optId, entityType: z.string().optional(),
    entityId: z.string().optional(), from: isoDate.optional(), to: isoDate.optional(),
  }, 'GET', () => '/admin/audit-logs'],
  ['crm_list_sessions', 'List sessions', 'Active sign-in sessions of all users.', READ, { ...page }, 'GET', () => '/super-admin/sessions'],
  ['crm_terminate_session', 'Terminate session', 'Sign out one session.', DANGER, { sessionId: id }, 'DELETE', (a) => `/super-admin/sessions/${a.sessionId}`, ['sessionId']],
  ['crm_terminate_user_sessions', 'Sign user out everywhere', 'Sign a user out of every device.', DANGER, { userId: id }, 'POST', (a) => `/super-admin/users/${a.userId}/terminate-sessions`, ['userId']],
  ['crm_broadcast_notification', 'Broadcast notification', 'Send a notification to everyone, or to one role.', WRITE, {
    title: z.string().min(1).max(200), body: z.string().max(1000).optional(), roleCode: z.string().max(50).optional(),
  }, 'POST', () => '/super-admin/notifications/broadcast'],
  ['crm_my_notifications', 'Owner notifications', 'Notifications for the owner account.', READ, { ...page, unreadOnly: z.boolean().optional() }, 'GET', () => '/crm/notifications'],
];

const INSTRUCTIONS = `You manage the RMW CRM with full Owner access.
- Resolve names to ids first: crm_lookups (websites, statuses, users), crm_list_roles, crm_list_teams.
- Prefer read tools to answer questions; summarise numbers clearly.
- Before any destructive action (delete, block/suspend, merge, role or settings changes, AI calls, signing users out), state exactly what will change and get the user's confirmation.
- Never reveal phone numbers or emails in bulk unless the user asks.`;

export function createServer() {
  const server = new McpServer({ name: 'rmw-crm', version: '1.0.0' }, { instructions: INSTRUCTIONS });

  for (const [name, title, description, annotations, shape, method, path, pathKeys = []] of TOOLS) {
    server.registerTool(name, { title, description, inputSchema: shape, annotations: { title, ...annotations } }, async (args = {}) => {
      try {
        const rest = split(args, pathKeys);
        const data = await crm(method, path(args), method === 'GET' ? { query: rest } : { body: Object.keys(rest).length ? rest : undefined });
        const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        return { content: [{ type: 'text', text: text.length > 200_000 ? `${text.slice(0, 200_000)}\n…(truncated)` : text }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] };
      }
    });
  }

  return server;
}

export const TOOL_COUNT = TOOLS.length;
