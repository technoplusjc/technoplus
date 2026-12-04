/* Configuración única del proyecto.
   Al conectar Supabase, pega aquí la URL y la clave pública (anon o publishable).
   La seguridad real está en las políticas RLS del servidor. */

export const CONFIG = {
  supabaseUrl: 'https://fyuncairbjhwomtkwacq.supabase.co',
  supabaseAnonKey: 'sb_publishable_d5Q1NFbv1xltHzsFthKIbA_Y4iTP1GO',

  // Carpeta secreta del panel. Si la renombras, cambia SOLO esta línea.
  adminBase: '/gestion-tp-4f7c/',

  // Modo local de desarrollo. Para Supabase, configura la URL/key y cambia a false.
  demo: false,
  demoEmail: 'demo@technoplus.co',
  demoPassword: 'TechnoPlus2026',

  whatsapp: '573002540306',
  pageSize: 24,
  idleMinutes: 30,
  brand: 'Techno Plus',
};

export function supabaseReady() {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(CONFIG.supabaseUrl.trim())
    && CONFIG.supabaseAnonKey.trim().length > 30;
}

export function isDemo() {
  return CONFIG.demo || !supabaseReady();
}

