import { isUserPro } from '../integrations/razorpay/razorpay.service.js';
import { authService } from '../services/auth/authService.js';
import { ssoService } from '../services/auth/ssoService.js';
import { enabledProviders } from '../services/auth/ssoProviders.js';
import { socialSignup } from '../services/auth/socialSignup.js';
import { passkeyService } from '../services/auth/passkeyService.js';
import { passkeyRepo } from '../repositories/passkeyRepo.js';
import { firebaseService } from '../services/auth/firebaseService.js';
import { qrLoginService } from '../services/auth/qrLoginService.js';
import { signInSchemaReady } from '../services/auth/signInSchema.js';
import { userRepo } from '../repositories/userRepo.js';
import { audit } from '../services/auditService.js';
import { settingsService } from '../services/settingsService.js';
import { isOtpProviderConfigured } from '../services/auth/otpService.js';
import { query } from '../config/db.js';
import { ok } from '../utils/http.js';

export const authController = {
  async registerRequest(req, res) {
    const r = await authService.registerRequest(req, req.body);
    ok(res, r, 'Your request has been submitted. You can sign in once a Super Admin approves it.', 201);
  },
  async login(req, res) { ok(res, await authService.loginWithPassword(req, res, req.body)); },
  async sendOtp(req, res) { ok(res, await authService.requestLoginOtp(req, res, req.body), 'If this number is registered, a code has been sent.'); },
  async resendOtp(req, res) { ok(res, await authService.resendOtp(req)); },
  async verifyOtp(req, res) { ok(res, await authService.verifyOtp(req, res, req.body)); },
  async pendingChallenge(req, res) { ok(res, await authService.pendingChallenge(req)); },
  async socialSignupPending(req, res) { ok(res, socialSignup.pending(req)); },
  async socialSignup(req, res) { ok(res, await socialSignup.complete(req, res, req.body), 'Your account request has been sent for approval.'); },
  async passkeyLoginOptions(req, res) { ok(res, await passkeyService.loginOptions(req, res)); },
  async passkeyLogin(req, res) { ok(res, await passkeyService.login(req, res, req.body)); },
  async passkeyRegisterOptions(req, res) { ok(res, await passkeyService.registerOptions(req, res)); },
  async passkeyRegister(req, res) { ok(res, await passkeyService.register(req, res, req.body)); },
  async passkeyApproveOptions(req, res) { ok(res, await passkeyService.approveOptions(req, res)); },
  async passkeys(req, res) { ok(res, await passkeyService.list(req)); },
  async removePasskey(req, res) { await passkeyService.remove(req, Number(req.params.id)); ok(res, null, 'Removed'); },
  async firebaseLogin(req, res) { ok(res, await firebaseService.signIn(req, res, req.body)); },
  async ssoStart(req, res) { await ssoService.start(req, res, req.params.provider); },
  async ssoCallback(req, res) { await ssoService.callback(req, res, req.params.provider); },
  async qrStart(req, res) { ok(res, await qrLoginService.start(req, res)); },
  async qrPoll(req, res) { ok(res, await qrLoginService.poll(req, res)); },
  async qrInfo(req, res) { ok(res, await qrLoginService.info(req, req.body)); },
  async qrDecide(req, res) { ok(res, await qrLoginService.decide(req, res, req.body)); },
  async trustDevice(req, res) { await authService.trustCurrentDevice(req, req.body); ok(res, null, 'This device is now trusted'); },
  async sessions(req, res) { ok(res, await authService.listSessions(req)); },
  async revokeSession(req, res) { await authService.revokeOwnSession(req, Number(req.params.id)); ok(res, null, 'Device signed out'); },
  async logoutAll(req, res) { ok(res, await authService.logoutAllOthers(req), 'Signed out of all other devices'); },
  async logout(req, res) { await authService.logout(req, res); ok(res, null, 'Signed out'); },
  async forgot(req, res) {
    await authService.forgotPassword(req, req.body);
    ok(res, null, 'If an account exists for this email, a reset link has been sent.');
  },
  async reset(req, res) { await authService.resetPassword(req, req.body); ok(res, null, 'Password updated. Please sign in.'); },
  async changePassword(req, res) { await authService.changePassword(req, req.body); ok(res, null, 'Password changed'); },

  async me(req, res) {
    const { user, ctx, session } = req.auth;
    ok(res, {
      user,
      roles: ctx.roles,
      permissions: [...ctx.permissions],
      websites: ctx.websites,
      teams: ctx.teams,
      areas: { crm: ctx.permissions.has('area.crm'), admin: ctx.permissions.has('area.admin'), superAdmin: ctx.permissions.has('area.super_admin') },
      session: { id: session.id, authMethod: session.auth_method, otpVerifiedAt: session.otp_verified_at },
      pro: await isUserPro(await userRepo.findAuthById(user.id)),
    });
  },

  async updateProfile(req, res) {
    await userRepo.update(req.auth.user.id, { fullName: req.body.fullName });
    await audit('USER_UPDATED', { actorId: req.auth.user.id, entityType: 'user', entityId: req.auth.user.id, req, meta: { fields: ['fullName'], self: true } });
    ok(res, null, 'Profile updated');
  },

  /** Saves the CRM look this user installed (and whether they finished the tour), so it follows them to any browser. */
  async updateUi(req, res) {
    const { version, tourDone } = req.body;
    await query('UPDATE users SET ui_version = COALESCE(?, ui_version), ui_tour_done = COALESCE(?, ui_tour_done) WHERE id = ?', [version ?? null, tourDone == null ? null : (tourDone ? 1 : 0), req.auth.user.id]);
    ok(res, null, 'Saved');
  },

  async updateAvatar(req, res) {
    await userRepo.update(req.auth.user.id, { avatar: req.body.avatar });
    await audit('USER_UPDATED', { actorId: req.auth.user.id, entityType: 'user', entityId: req.auth.user.id, req, meta: { fields: ['avatar'], self: true, removed: !req.body.avatar } });
    ok(res, null, req.body.avatar ? 'Profile picture updated' : 'Profile picture removed');
  },

  async requestMobileChange(req, res) { ok(res, await authService.requestMobileChange(req, req.body), 'Verification code sent to the new number'); },
  async requestEmailChange(req, res) { ok(res, await authService.requestEmailChange(req, req.body), 'Verification code sent to the new email'); },
  async verifyEmailChange(req, res) { ok(res, await authService.verifyEmailChange(req, req.body), 'Email updated'); },
  async verifyMobileChange(req, res) { ok(res, await authService.verifyMobileChange(req, req.body), 'Mobile number updated'); },

  /** Public data needed by the registration and login screens. */
  async publicConfig(_req, res) {
    const [departments, teams, websites, extraSignIn, firebase, passkeys] = await Promise.all([
      query('SELECT id, name FROM departments WHERE is_active = 1 ORDER BY name'),
      query('SELECT id, name, department_id FROM teams WHERE is_active = 1 ORDER BY name'),
      query('SELECT id, code, name FROM websites WHERE is_active = 1 ORDER BY id'),
      signInSchemaReady(),
      firebaseService.publicConfig(),
      passkeyRepo.ready(),
    ]);
    ok(res, {
      departments, teams, websites,
      otpEnabled: isOtpProviderConfigured(),
      smartSignIn: extraSignIn,
      firebase,
      passkeys,
      socialProviders: extraSignIn ? enabledProviders() : [],
      trustedDeviceDays: await settingsService.get('auth.trusted_device_days_options'),
      trustedDeviceDefault: await settingsService.get('auth.trusted_device_default_days'),
    });
  },
};
