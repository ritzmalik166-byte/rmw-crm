/** Permission catalogue and default role grants. Seeded into the DB; the DB is the source of truth at runtime. */
export const PERMISSIONS = [
  ['area.crm', 'area', 'Access the CRM workspace'],
  ['area.admin', 'area', 'Access the Admin panel'],
  ['area.super_admin', 'area', 'Access the Super Admin panel'],

  ['lead.view', 'lead', 'View leads assigned to self'],
  ['lead.view_all', 'lead', 'View all leads for accessible websites'],
  ['lead.create', 'lead', 'Create leads manually'],
  ['lead.edit', 'lead', 'Edit lead details and status'],
  ['lead.delete', 'lead', 'Delete leads'],
  ['lead.assign', 'lead', 'Assign unassigned leads'],
  ['lead.reassign', 'lead', 'Reassign leads between users'],
  ['lead.export', 'lead', 'Export leads'],
  ['lead.merge', 'lead', 'Resolve duplicates and merge leads'],
  ['career.view', 'lead', 'View career applications and resumes'],
  ['lead.channel.meta', 'lead', 'View Meta (Facebook + Instagram) leads: dashboard section, sidebar and Meta channel'],
  ['lead.channel.client', 'lead', 'View Client Leads: leads from client landing pages (Lead Capture API), sidebar tab'],

  ['user.view', 'user', 'View users'],
  ['user.create', 'user', 'Create users'],
  ['user.edit', 'user', 'Edit users'],
  ['user.disable', 'user', 'Disable or suspend users'],
  ['user.approve', 'user', 'Approve or reject registration requests'],
  ['user.block', 'user', 'Block or unblock any account (Owner only)'],

  ['role.view', 'role', 'View roles and permissions'],
  ['role.manage', 'role', 'Manage roles and their permissions'],

  ['team.manage', 'org', 'Manage teams and members'],
  ['department.manage', 'org', 'Manage departments'],
  ['website.manage', 'org', 'Manage websites'],

  ['analytics.view', 'analytics', 'View analytics'],
  ['analytics.export', 'analytics', 'Export analytics'],

  ['aicall.view', 'ai calling', 'Listen to AI call recordings and read transcripts on leads they can see'],
  ['aicall.manage', 'ai calling', 'Configure the AI calling agent (on/off, websites, hours, script)'],

  ['whatsapp.send', 'whatsapp', 'See WhatsApp messages on leads they can see and send approved templates to them'],
  ['whatsapp.manage', 'whatsapp', 'Configure WhatsApp (AiSensy templates, automatic messages, on/off)'],

  ['integration.view', 'integration', 'View integrations and health'],
  ['integration.manage', 'integration', 'Manage integrations and keys'],

  ['lead_config.manage', 'settings', 'Manage lead statuses and sources'],
  ['settings.view', 'settings', 'View system settings'],
  ['settings.manage', 'settings', 'Manage system settings'],
  ['notification.broadcast', 'settings', 'Send system notifications'],

  ['audit.view', 'security', 'View audit logs'],
  ['session.view_all', 'security', 'View sessions of all users'],
  ['session.revoke_any', 'security', 'Terminate any user session'],
];

const ALL = PERMISSIONS.map(([code]) => code);

/** Permissions that only the Owner holds. They can never be granted to another role. */
export const OWNER_ONLY_PERMISSIONS = ['user.block'];

/** Integration permissions: only Owner and Super Admin ever hold them (enforced in userRepo.loadAuthContext). */
/** The only permissions that can be granted to a single user on top of their role (Edit user → Lead access). */
export const USER_GRANTABLE_PERMISSIONS = ['lead.channel.client', 'lead.channel.meta'];

export const INTEGRATION_PERMISSIONS = ['integration.view', 'integration.manage'];

export const ROLES = [
  {
    code: 'OWNER', name: 'Owner', level: 1000, description: 'System owner: full control, including blocking any account',
    permissions: ALL,
  },
  {
    code: 'SUPER_ADMIN', name: 'Super Admin', level: 100, description: 'Full system control',
    permissions: ALL.filter((c) => !OWNER_ONLY_PERMISSIONS.includes(c)),
  },
  {
    code: 'ADMIN', name: 'Admin', level: 50, description: 'Operational management',
    permissions: [
      'area.crm', 'area.admin',
      'lead.view', 'lead.view_all', 'lead.create', 'lead.edit', 'lead.assign', 'lead.reassign', 'lead.export', 'lead.merge', 'lead.channel.meta', 'lead.channel.client',
      'aicall.view', 'whatsapp.send',
      'user.view', 'user.edit', 'user.disable',
      'role.view', 'team.manage', 'department.manage',
      'analytics.view', 'analytics.export',
      'lead_config.manage', 'settings.view',
    ],
  },
  {
    code: 'NORMAL_USER', name: 'Normal User', level: 10, description: 'Marketing / sales employee',
    permissions: ['area.crm', 'lead.view', 'lead.edit', 'aicall.view', 'whatsapp.send'],
  },
];

export const WEBSITES = [
  { code: 'MPF', name: 'MyPropertyFact', domain: 'mypropertyfact.in', prefix: 'MPF' },
  { code: 'RMW', name: 'Ritz Media World', domain: 'ritzmediaworld.com', prefix: 'RMW' },
  { code: 'CT', name: 'Contenaissance', domain: 'contenaissance.com', prefix: 'CT' },
];

export const LEAD_STATUSES = [
  { code: 'NEW', name: 'New', color: 'blue', isDefault: 1 },
  { code: 'CONTACTED', name: 'Contacted', color: 'sky' },
  { code: 'INTERESTED', name: 'Interested', color: 'violet' },
  { code: 'FOLLOW_UP', name: 'Follow-up', color: 'amber' },
  { code: 'QUALIFIED', name: 'Qualified', color: 'indigo' },
  { code: 'SITE_VISIT', name: 'Site visit', color: 'indigo' },
  { code: 'NEGOTIATION', name: 'Negotiation', color: 'violet' },
  { code: 'CONVERTED', name: 'Converted', color: 'green', isConversion: 1, isClosed: 1 },
  { code: 'NOT_INTERESTED', name: 'Not interested', color: 'slate', isClosed: 1 },
  { code: 'LOST', name: 'Lost', color: 'red', isClosed: 1 },
];

export const DEFAULT_SETTINGS = {
  // Sliding sessions: every request within the idle window pushes expiry forward, so active users stay signed in.
  'auth.session_idle_minutes': 10080, // 7 days without any activity signs the session out
  'auth.session_absolute_days': 30, // session lifetime, renewed while the user keeps using the CRM
  // Concurrent device limit. Signing in on a new device beyond the limit signs out the oldest session.
  'billing.plan': 'FREE', // FREE | PRO
  'auth.max_sessions_free': 1,
  'auth.max_sessions_pro': 4,
  'billing.pro_until': null, // ISO date the paid Pro period ends (set by Razorpay payments); null = no end date
  'billing.seats': 0,
  'billing.pro_price_monthly': 599, // INR per user per month, billed monthly (excl. GST)
  'billing.pro_price_annual': 499, // INR per user per month, billed yearly (excl. GST)
  'auth.trusted_device_days_options': [7, 30, 90],
  'auth.trusted_device_default_days': 30,
  'auth.password_reset_ttl_minutes': 30,
  'leads.auto_assign': 'NONE', // NONE | ROUND_ROBIN_TEAM
  'followups.reminder_minutes_before': 30,
};

export const NOTIFICATION_TYPES = ['NEW_LEAD', 'LEAD_ASSIGNED', 'LEAD_REASSIGNED', 'FOLLOWUP_DUE', 'FOLLOWUP_OVERDUE', 'ASSIGNMENT_REMINDER', 'ASSIGNMENT_ACKNOWLEDGED', 'AI_CALL_RESULT', 'SYSTEM', 'ACCOUNT_REQUEST'];
