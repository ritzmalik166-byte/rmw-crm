import 'dotenv/config';
import { z } from 'zod';

const bool = (d) => z.string().optional().transform((v) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(v.toLowerCase())));
const int = (d) => z.string().optional().transform((v) => (v === undefined || v === '' ? d : parseInt(v, 10)));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: int(4000),
  APP_URL: z.string().default('http://localhost:3000'),
  PUBLIC_API_URL: z.string().optional(), // base URL shown for the public Lead Capture API (default APP_URL)
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  TRUST_PROXY: int(1),
  LOG_LEVEL: z.string().default('info'),

  DB_HOST: z.string(),
  DB_PORT: int(3306),
  DB_NAME: z.string(),
  DB_USER: z.string(),
  DB_PASSWORD: z.string(),
  DB_SSL: bool(true),
  DB_SSL_CA: z.string().optional(), // optional CA certificate (path or PEM) when DB_SSL=true
  DB_POOL_SIZE: int(10),

  REDIS_URL: z.string().optional(),

  SESSION_COOKIE_NAME: z.string().default('crm_sid'),
  // Owner API token for the Claude MCP connector. Store only the SHA-256 hash (npm run mcp:token).
  OWNER_API_TOKEN_SHA256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  DEVICE_COOKIE_NAME: z.string().default('crm_did'),
  CHALLENGE_COOKIE_NAME: z.string().default('crm_chal'),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: bool(false),
  APP_ENCRYPTION_KEY: z.string().min(32, 'APP_ENCRYPTION_KEY must be at least 32 chars'),

  // Social sign-in through Firebase Authentication. When set, it replaces the direct provider keys below.
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_WEB_API_KEY: z.string().optional(),
  FIREBASE_AUTH_DOMAIN: z.string().optional(), // default {project}.firebaseapp.com
  FIREBASE_LOGIN_PROVIDERS: z.string().default('google'), // google,microsoft,apple,github,facebook,yahoo,twitter

  // Sign in with Google / Microsoft / LinkedIn. Each button appears once its keys are set (and migration 027 is applied).
  // Redirect URL to register with each provider: {base}/api/auth/sso/google|microsoft|linkedin/callback
  SSO_REDIRECT_BASE_URL: z.string().optional(), // default APP_URL; use http://localhost:3000 for local testing
  GOOGLE_LOGIN_CLIENT_ID: z.string().optional(),
  GOOGLE_LOGIN_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_LOGIN_CLIENT_ID: z.string().optional(),
  MICROSOFT_LOGIN_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_LOGIN_TENANT_ID: z.string().optional().refine((v) => !v || /^[0-9a-f-]{36}$/i.test(v), 'must be your own directory (tenant) ID, not "common"'),
  LINKEDIN_LOGIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_LOGIN_CLIENT_SECRET: z.string().optional(),

  SMS_API_URL: z.string().optional(),
  SMS_API_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().optional(),
  SMS_OTP_TEMPLATE: z.string().optional(),
  SMS_TEMPLATE_ID: z.string().optional(),
  OTP_SECRET: z.string().min(32, 'OTP_SECRET must be at least 32 chars'),
  OTP_LENGTH: int(6),
  OTP_TTL_SECONDS: int(300),
  OTP_RESEND_COOLDOWN_SECONDS: int(60),
  OTP_MAX_ATTEMPTS: int(5),
  OTP_MAX_SENDS_PER_HOUR: int(5),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: int(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default('RMW CRM <no-reply@ritzmediaworld.com>'),

  MPF_API_URL: z.string().optional(),
  MPF_CRM_EXPORT_KEY: z.string().optional(),
  MPF_ADMIN_EMAIL: z.string().optional(),
  MPF_ADMIN_PASSWORD: z.string().optional(),
  RMW_ENQUIRY_LIST_URL: z.string().optional(),
  RMW_RESUME_BASE_URL: z.string().default('https://ritzmediaworld.com'),
  CT_API_URL: z.string().optional(),
  CT_ADMIN_EMAIL: z.string().optional(),
  CT_ADMIN_PASSWORD: z.string().optional(),
  SYNC_INTERVAL_MINUTES: int(0),
  // Near-real-time Meta lead poll (safety net for missed webhooks). 0 disables.
  META_LIVE_POLL_SECONDS: int(60),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@ritzmediaworld.com'),
  EXPO_ACCESS_TOKEN: z.string().optional(), // optional: only needed if Expo push security is enabled for the project

  // Meta (Facebook + Instagram) Lead Ads. The integration stays disabled until APP_ID, APP_SECRET and REDIRECT_URI are set.
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_REDIRECT_URI: z.string().optional(), // {APP_URL}/api/integrations/meta/oauth/callback
  META_API_VERSION: z.string().optional().transform((v) => (v && /^v\d+\.\d+$/.test(v.trim()) ? v.trim() : 'v23.0')),
  META_LOGIN_CONFIG_ID: z.string().optional(), // Facebook Login for Business configuration id (replaces the scope list)
  META_WEBHOOK_VERIFY_TOKEN: z.string().optional(), // any random string; paste the same value in the Meta app webhook settings

  // AI calling agent (calls new leads a few minutes after they arrive). Provider keys stay here; on/off, hours and script are set in Super Admin → AI calling.
  // Razorpay (Pro plan payments). Billing page stays disabled until KEY_ID and KEY_SECRET are set.
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(), // same value as in Razorpay Dashboard -> Webhooks
  AI_CALL_WEBHOOK_SECRET: z.string().optional(), // random string; the provider's result webhook must send it (?token= or x-vapi-secret header)
  AI_CALL_RECORDINGS_DIR: z.string().default('storage/ai-call-recordings'), // local copies of call recordings
  AI_CALL_TEST_MODE: bool(false), // TESTING ONLY: call every new lead, even junk / internal / repeat / already worked
  AI_CALL_ALLOW_SIMULATOR: bool(false), // allow the built-in simulator in production (it never dials; for demos only)
  AI_CALL_LOCAL_MODE: bool(false), // LOCAL TESTING ONLY: auto-call only leads added by hand in the CRM; never website / Meta / synced leads
  VAPI_API_KEY: z.string().optional(),
  VAPI_ASSISTANT_ID: z.string().optional(),
  VAPI_PHONE_NUMBER_ID: z.string().optional(), // the Indian number (SIP trunk from Plivo / Exotel / Tata) imported into Vapi
  BOLNA_API_KEY: z.string().optional(),
  BOLNA_AGENT_ID: z.string().optional(),
  BOLNA_FROM_NUMBER: z.string().optional(), // optional caller number, E.164 (+91…)
  AISENSY_API_KEY: z.string().optional(), // AiSensy dashboard -> Manage / Developer -> API key
  AISENSY_API_URL: z.string().default('https://backend.aisensy.com/campaign/t1/api/v2'),
  WHATSAPP_DRY_RUN: bool(false), // TESTING: record WhatsApp messages as sent without calling AiSensy
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n' + parsed.error.issues.map((i) => ` - ${i.path.join('.')}: ${i.message}`).join('\n'));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
if (isProd && env.AI_CALL_LOCAL_MODE) {
  console.error('AI_CALL_LOCAL_MODE is for local testing only and must not be set when NODE_ENV=production.');
  process.exit(1);
}
export const corsOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
