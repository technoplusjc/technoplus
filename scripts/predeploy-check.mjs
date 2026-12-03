import { readFileSync } from 'node:fs';

const config = readFileSync('public/js/config.js', 'utf8');
const issues = [];
const url = config.match(/supabaseUrl:\s*'([^']*)'/)?.[1] || '';
const anon = config.match(/supabaseAnonKey:\s*'([^']*)'/)?.[1] || '';
const demo = config.match(/demo:\s*(true|false)/)?.[1];

if (demo !== 'false') issues.push('El modo demo/local sigue activo.');
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) issues.push('Falta una URL válida de Supabase.');
if (anon.length < 30 || /tu_clave|placeholder/i.test(anon)) issues.push('Falta la clave pública anon o publishable de Supabase.');
if (/service[_-]?role|secret[_-]?key/i.test(config)) issues.push('La configuración pública contiene texto de una clave secreta.');

if (issues.length) {
  console.error('Publicación cancelada:');
  issues.forEach((issue) => console.error(`- ${issue}`));
  process.exit(1);
}
console.log('Configuración lista para publicar: modo local apagado, Supabase configurado y sin claves secretas en el frontend.');
