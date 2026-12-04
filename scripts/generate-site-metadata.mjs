import { readFileSync, rmSync, writeFileSync } from 'node:fs';

function getProductionOrigin() {
  const configured = process.env.SITE_ORIGIN || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!configured) return null;

  const candidate = configured.includes('://') ? configured : `https://${configured}`;
  const url = new URL(candidate);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SITE_ORIGIN debe ser un dominio HTTPS sin ruta, parámetros ni credenciales.');
  }
  return url.origin;
}

const indexPath = 'public/index.html';
const robotsPath = 'public/robots.txt';
const sitemapPath = 'public/sitemap.xml';
const origin = getProductionOrigin();

const index = readFileSync(indexPath, 'utf8');
const robots = readFileSync(robotsPath, 'utf8');

if (origin) {
  writeFileSync(indexPath, index.replace('<!-- SITE_CANONICAL -->', `<link rel="canonical" href="${origin}/">`));
  writeFileSync(robotsPath, robots.replace('# SITE_SITEMAP', `Sitemap: ${origin}/sitemap.xml`));
  writeFileSync(sitemapPath, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${origin}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`);
  console.log(`Metadatos del sitio configurados para ${origin}.`);
} else {
  writeFileSync(indexPath, index.replace('<!-- SITE_CANONICAL -->', ''));
  writeFileSync(robotsPath, robots.replace('# SITE_SITEMAP', ''));
  rmSync(sitemapPath, { force: true });
  console.warn('Dominio de producción no configurado: se omitieron canonical y sitemap. Define SITE_ORIGIN en Vercel.');
}

