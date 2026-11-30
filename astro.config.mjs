import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.malaheim.com',
  trailingSlash: 'always',
  build: { assets: 'assets' },
  // Espace client et dossiers : pages privées en noindex, exclues du plan du site
  integrations: [sitemap({ filter: (page) => !/\/(compte|dossier)\//.test(page) })],
  redirects: { '/simulateur-wms/': '/simulateurs/wms/' },
});
