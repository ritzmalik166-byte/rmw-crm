import { z } from 'zod';
import { passwordSchema, mobileSchema, emailSchema, avatarSchema } from './common.js';
import { LEAD_SOURCE_TYPE_LIST } from '../config/leadSources.js';

const id = z.coerce.number().int().positive();
const optId = id.optional().nullable();
const str = (max = 255) => z.string().trim().max(max);
const optStr = (max = 255) => z.string().trim().max(max).optional().nullable().transform((v) => (v === '' ? null : v));
const bool = z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]);

const passkeyResponse = z.object({
  id: z.string().min(10).max(2000), rawId: z.string().max(2000), type: z.literal('public-key'),
  response: z.record(z.any()), clientExtensionResults: z.record(z.any()).default({}), authenticatorAttachment: z.string().max(40).optional().nullable().transform((v) => v || undefined),
});

export const auth = {
  passkey: z.object({ response: passkeyResponse }),
  register: z.object({
    fullName: str(150).min(2, 'Enter your full name'),
    mobile: mobileSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    avatar: avatarSchema.refine(Boolean, 'Upload a profile picture'),
    departmentId: optId,
    teamId: optId,
    websiteIds: z.array(id).max(10).default([]),
    notes: optStr(1000),
  }).refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),
  login: z.object({ email: emailSchema, password: z.string().min(1).max(128) }),
  otpSend: z.object({ mobile: mobileSchema }),
  otpVerify: z.object({
    otp: z.string().trim().regex(/^\d{4,8}$/, 'Enter the code you received'),
    trustDevice: z.boolean().default(false),
    trustDays: z.coerce.number().int().optional(),
  }),
  socialSignup: z.object({ fullName: str(150).min(2, 'Enter your full name'), mobile: mobileSchema, avatar: avatarSchema.refine(Boolean, 'Upload a profile picture') }),
  firebaseLogin: z.object({ idToken: z.string().min(100).max(8192) }),
  qrInfo: z.object({ token: z.string().min(40).max(64) }),
  qrDecide: z.object({ token: z.string().min(40).max(64), approve: z.boolean(), code: z.string().trim().regex(/^\d{2}$/, 'Enter the two-digit number shown on your computer').optional(), passkey: passkeyResponse.optional() }),
  trust: z.object({ days: z.coerce.number().int() }),
  forgot: z.object({ email: emailSchema }),
  reset: z.object({ token: z.string().min(20).max(200), password: passwordSchema, confirmPassword: z.string() })
    .refine((d) => d.password === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] }),
  changePassword: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }),
  profile: z.object({ fullName: str(150).min(2) }),
  uiPrefs: z.object({ version: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(), tourDone: z.boolean().optional() }),
  avatar: z.object({ avatar: avatarSchema }),
  mobileChangeRequest: z.object({ mobile: mobileSchema, currentPassword: z.string().min(1).max(128) }),
  emailChangeRequest: z.object({ email: emailSchema, currentPassword: z.string().min(1).max(128) }),
  emailChangeVerify: z.object({ otp: z.string().trim().regex(/^\d{4,8}$/, 'Enter the code you received') }),
  mobileChangeVerify: z.object({ otp: z.string().trim().regex(/^\d{4,8}$/, 'Enter the code you received') }),
};

export const pagination = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });

export const leads = {
  listQuery: pagination.extend({
    search: optStr(100), websiteId: optId, statusId: optId, source: optStr(), campaign: optStr(),
    channel: z.enum(['meta', 'website', 'client']).optional().or(z.literal('').transform(() => undefined)),
    sourceType: z.enum(LEAD_SOURCE_TYPE_LIST).optional().or(z.literal('').transform(() => undefined)),
    formId: z.string().trim().regex(/^\d{1,32}$/).optional().or(z.literal('').transform(() => undefined)),
    pageId: z.string().trim().regex(/^\d{1,32}$/).optional().or(z.literal('').transform(() => undefined)),
    assignedUserId: z.union([z.literal('me'), z.literal('unassigned'), id]).optional(),
    from: optStr(40).refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Invalid date'),
    to: optStr(40).refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Invalid date'),
    duplicates: bool.optional(),
    summary: bool.optional(),
    junk: z.enum(['hide', 'only', 'all']).optional(),
    pipeline: z.enum(['mpf', 'ct', 'ctmpl', 'rmw', 'career', 'general']).optional(),
    formType: optStr(80),
    clientName: optStr(150),
    metaCampaign: optStr(255), adSet: optStr(255), ad: optStr(255),
    interest: optStr(100),
    sort: z.enum(['created_at', 'received_at', 'updated_at', 'name', 'status', 'website']).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
  }),
  create: z.object({
    websiteId: id, name: str(150).min(1), phone: optStr(40), email: z.string().trim().email().max(190).optional().nullable().or(z.literal('').transform(() => null)),
    location: optStr(), interest: optStr(), message: optStr(20000), source: optStr(100), medium: optStr(100), campaign: optStr(),
  }),
  update: z.object({
    name: optStr(150), phone: optStr(40), email: z.string().trim().email().max(190).optional().nullable(), location: optStr(), interest: optStr(),
    message: optStr(20000), statusId: optId,
  }),
  assign: z.object({ userId: id.nullable(), reason: optStr(500), grantAccess: z.boolean().optional() }),
  bulk: z.object({
    ids: z.array(id).min(1).max(200), action: z.enum(['assign', 'status']), userId: id.nullable().optional(), statusId: optId, reason: optStr(500), grantAccess: z.boolean().optional(),
  }),
  note: z.object({ body: str(5000).min(1, 'Note cannot be empty') }),
  followup: z.object({
    dueAt: z.string().datetime({ offset: true }), notes: optStr(5000), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'), userId: optId,
  }),
  followupUpdate: z.object({
    dueAt: z.string().datetime({ offset: true }).optional(), notes: optStr(5000), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
    status: z.enum(['UPCOMING', 'COMPLETED', 'CANCELLED']).optional(),
  }),
  followupQuery: pagination.extend({ scope: z.enum(['mine', 'all']).default('mine'), status: z.enum(['UPCOMING', 'COMPLETED', 'OVERDUE', 'today']).optional() }),
  duplicate: z.object({ action: z.enum(['MERGE', 'KEEP_SEPARATE']), primaryLeadId: optId }),
};

export const admin = {
  approve: z.object({ roleId: id, departmentId: optId, teamIds: z.array(id).default([]), websiteIds: z.array(id).min(1, 'Grant access to at least one website') }),
  reject: z.object({ reason: optStr(500) }),
  userQuery: pagination.extend({ search: optStr(100), status: z.enum(['PENDING_APPROVAL', 'ACTIVE', 'DISABLED', 'SUSPENDED', 'REJECTED', 'BLOCKED']).optional(), roleCode: optStr(50), websiteId: optId }),
  userCreate: z.object({
    fullName: str(150).min(2), email: emailSchema, mobile: mobileSchema, password: passwordSchema, roleId: id,
    departmentId: optId, teamIds: z.array(id).default([]), websiteIds: z.array(id).default([]),
  }),
  userUpdate: z.object({
    fullName: str(150).min(2).optional(), avatar: avatarSchema.optional(), roleId: id.optional(),
    departmentId: optId, teamIds: z.array(id).optional(), websiteIds: z.array(id).optional(), newPassword: passwordSchema.optional(),
    extraPermissions: z.array(z.enum(['lead.channel.client', 'lead.channel.meta'])).optional(),
    deniedPermissions: z.array(z.enum(['lead.channel.client', 'lead.channel.meta'])).optional(),
  }),
  userStatus: z.object({ status: z.enum(['ACTIVE', 'DISABLED', 'SUSPENDED', 'BLOCKED']), reason: optStr(500) }),
  department: z.object({ name: str(100).min(2), description: optStr(), isActive: z.boolean().optional() }),
  departmentUpdate: z.object({ name: str(100).min(2).optional(), description: optStr(), isActive: z.boolean().optional() }),
  team: z.object({ name: str(100).min(2), departmentId: id, websiteId: optId, description: optStr() }),
  teamUpdate: z.object({ name: str(100).min(2).optional(), departmentId: id.optional(), websiteId: optId, description: optStr(), isActive: z.boolean().optional() }),
  teamMembers: z.object({ members: z.array(z.object({ userId: id, isLead: z.boolean().default(false) })).max(500) }),
  website: z.object({ name: str(100).optional(), domain: optStr(), isActive: z.boolean().optional() }),
  status: z.object({
    code: z.string().trim().regex(/^[A-Z][A-Z0-9_]{1,39}$/, 'Use UPPER_SNAKE_CASE'), name: str(80).min(1), color: optStr(20),
    sortOrder: z.coerce.number().int().optional(), isConversion: z.boolean().optional(), isClosed: z.boolean().optional(),
  }),
  statusUpdate: z.object({
    name: str(80).optional(), color: optStr(20), sortOrder: z.coerce.number().int().optional(), isConversion: z.boolean().optional(),
    isClosed: z.boolean().optional(), isActive: z.boolean().optional(), isDefault: z.boolean().optional(),
  }),
  role: z.object({
    code: z.string().trim().regex(/^[A-Z][A-Z0-9_]{1,49}$/, 'Use UPPER_SNAKE_CASE'), name: str(100).min(2), description: optStr(),
    level: z.coerce.number().int().min(1).max(99), permissionCodes: z.array(z.string()).default([]),
  }),
  rolePermissions: z.object({ permissionCodes: z.array(z.string().max(80)) }),
  settings: z.object({ settings: z.record(z.any()) }),
  integration: z.object({ isActive: z.boolean().optional(), requireSignature: z.boolean().optional() }),
  rotateKey: z.object({ requireSignature: z.boolean().default(false) }),
  auditQuery: pagination.extend({ category: optStr(30), action: optStr(60), actorId: optId, entityType: optStr(50), entityId: optStr(64), from: optStr(40), to: optStr(40) }),
  analyticsQuery: z.object({ websiteId: optId, from: optStr(40), to: optStr(40) }),
  broadcast: z.object({ title: str(200).min(1), body: optStr(1000), roleCode: optStr(50) }),
};

export const notifications = {
  listQuery: pagination.extend({ unreadOnly: bool.optional() }),
  prefs: z.object({ preferences: z.array(z.object({ type: z.string(), inApp: z.boolean(), push: z.boolean(), email: z.boolean() })) }),
  subscribe: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(255), auth: z.string().max(255) }) }),
  unsubscribe: z.object({ endpoint: z.string().url().max(2000) }),
  expoToken: z.object({ token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/, 'Invalid push token'), platform: z.string().max(20).optional(), deviceName: z.string().max(150).optional() }),
  expoUnregister: z.object({ token: z.string().max(255) }),
};
