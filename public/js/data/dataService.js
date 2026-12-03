import { isDemo } from '../config.js';
import { demoBackend } from './demo.js';

let backendPromise = null;

/** Devuelve el adaptador activo (demo o Supabase) ya inicializado. */
export function db() {
  if (!backendPromise) {
    backendPromise = (async () => {
      if (isDemo()) {
        await demoBackend.init();
        return demoBackend;
      }
      const { supabaseBackend } = await import('./supabase.js');
      await supabaseBackend.init();
      return supabaseBackend;
    })();
  }
  return backendPromise;
}

export const isDemoMode = () => isDemo();

