/* Autenticación del panel.
   - DEMO: credenciales locales de demostración (sessionStorage).
   - SUPABASE: email + contraseña, MFA TOTP y comprobación de la tabla admins.
   La contraseña nunca se guarda en el repositorio. */

import { CONFIG, isDemo } from '../config.js';

const DEMO_KEY = 'tp_admin_session';
const IDLE_MS = CONFIG.idleMinutes * 60 * 1000;

function readDemo() {
  try {
    const raw = sessionStorage.getItem(DEMO_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeDemo(data) {
  try { sessionStorage.setItem(DEMO_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}

export const auth = {
  isDemo: () => isDemo(),

  async mfaState(user) {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    const { data: factors, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    const verifiedTotp = (factors?.totp || []).some((factor) => factor.status === 'verified');
    return {
      email: user.email,
      user,
      mfaRequired: verifiedTotp && aal?.currentLevel !== 'aal2',
      mfaEnrollmentRequired: !verifiedTotp,
    };
  },

  async beginMfaEnrollment() {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: factors, error: listError } = await sb.auth.mfa.listFactors();
    if (listError) throw listError;
    for (const factor of (factors?.totp || []).filter((item) => item.status !== 'verified')) {
      const { error } = await sb.auth.mfa.unenroll({ factorId: factor.id });
      if (error) throw error;
    }
    const { data, error } = await sb.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Techno Plus administración',
    });
    if (error) throw error;
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
  },

  async beginMfaReplacement() {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: aal, error: aalError } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) throw aalError;
    const { data: factors, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    const verified = (factors?.totp || []).filter((factor) => factor.status === 'verified');
    if (verified.length && aal?.currentLevel !== 'aal2') {
      throw new Error('Esta sesión debe confirmar primero su autenticador actual. Si ya no tienes ese código, el propietario del proyecto debe restablecer el factor en Supabase.');
    }
    const setup = await this.beginMfaEnrollment();
    return { ...setup, previousFactorIds: verified.map((factor) => factor.id) };
  },

  async verifyMfaReplacement(factorId, previousFactorIds, code) {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: challenge, error: challengeError } = await sb.auth.mfa.challenge({ factorId });
    if (challengeError) throw challengeError;
    const { error: verifyError } = await sb.auth.mfa.verify({
      factorId, challengeId: challenge.id, code,
    });
    if (verifyError) throw verifyError;

    const cleanupErrors = [];
    for (const oldFactorId of previousFactorIds) {
      const { error } = await sb.auth.mfa.unenroll({ factorId: oldFactorId });
      if (error) cleanupErrors.push(error.message);
    }
    const { data, error } = await sb.auth.getUser();
    if (error) throw error;
    return {
      email: data.user?.email,
      user: data.user,
      warning: cleanupErrors.length
        ? `El nuevo autenticador quedó activo, pero no se pudo retirar el anterior: ${cleanupErrors.join('; ')}`
        : '',
    };
  },

  async verifyMfaEnrollment(factorId, code) {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: challenge, error: challengeError } = await sb.auth.mfa.challenge({ factorId });
    if (challengeError) throw challengeError;
    const { error } = await sb.auth.mfa.verify({ factorId, challengeId: challenge.id, code });
    if (error) throw error;
    const { data } = await sb.auth.getUser();
    return { email: data.user?.email, user: data.user };
  },

  /** Recuperación de contraseña: Supabase envía un enlace mágico al correo. */
  async requestReset(email) {
    if (isDemo()) throw new Error('La recuperación por correo se activa al conectar Supabase.');
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const redirectTo = `${location.origin}${CONFIG.adminBase}?recuperar=1`;
    const { error } = await sb.auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo });
    if (error) throw new Error('No se pudo enviar el correo. Revisa la dirección e inténtalo de nuevo.');
  },

  async updatePassword(password) {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw new Error(error.message || 'No se pudo cambiar la contraseña.');
    await sb.auth.signOut();
  },

  async login(email, password) {
    if (isDemo()) {
      const ok = email.trim().toLowerCase() === CONFIG.demoEmail.toLowerCase()
        && password === CONFIG.demoPassword;
      if (!ok) throw new Error('Correo o contraseña incorrectos (modo demo).');
      writeDemo({ email: CONFIG.demoEmail, last: Date.now() });
      return { email: CONFIG.demoEmail, demo: true };
    }

    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error('Correo o contraseña incorrectos.');

    const { data: admin, error: adminErr } = await sb.from('admins')
      .select('user_id,email').eq('user_id', data.user.id).maybeSingle();
    if (adminErr || !admin) {
      await sb.auth.signOut();
      throw new Error('Esta cuenta no está registrada como administrador.');
    }

    return this.mfaState(data.user);
  },

  async verifyMfa(code) {
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data: factors } = await sb.auth.mfa.listFactors();
    const totp = (factors?.totp || []).find((factor) => factor.status === 'verified');
    if (!totp) throw new Error('No hay un factor MFA configurado.');
    const { data: challenge, error } = await sb.auth.mfa.challenge({ factorId: totp.id });
    if (error) throw error;
    const { error: verifyErr } = await sb.auth.mfa.verify({
      factorId: totp.id, challengeId: challenge.id, code,
    });
    if (verifyErr) throw new Error('Código incorrecto o vencido.');
    const { data } = await sb.auth.getUser();
    return { email: data.user?.email, user: data.user };
  },

  async current() {
    if (isDemo()) {
      const s = readDemo();
      if (!s) return null;
      if (Date.now() - s.last > IDLE_MS) {
        sessionStorage.removeItem(DEMO_KEY);
        return null;
      }
      return { email: s.email, demo: true };
    }
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    const { data } = await sb.auth.getSession();
    if (!data.session) return null;
    const { data: admin, error: adminError } = await sb.from('admins')
      .select('user_id').eq('user_id', data.session.user.id).maybeSingle();
    if (adminError || !admin) return null;
    return this.mfaState(data.session.user);
  },

  touch() {
    if (isDemo()) {
      const s = readDemo();
      if (s) writeDemo({ ...s, last: Date.now() });
    }
  },

  async logout() {
    if (isDemo()) {
      sessionStorage.removeItem(DEMO_KEY);
      return;
    }
    const { getClient } = await import('./supabase.js');
    const sb = await getClient();
    await sb.auth.signOut();
  },
};
