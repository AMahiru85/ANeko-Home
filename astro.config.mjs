// @ts-check
import { defineConfig, envField } from 'astro/config';

import vue from '@astrojs/vue';

// https://astro.build/config
export default defineConfig({
  site: process.env.SITE_URL,
  env: {
    schema: {
      API_URL: envField.string({ context: 'client', access: 'public', default: '/api' }),
    },
  },
  integrations: [vue()],
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    build: { assetsInlineLimit: path => path.endsWith('.woff2') ? false : undefined },
    server: {
      proxy: {
        '^/(admin|api)(/|\\?|$)': `http://127.0.0.1:${process.env.ADMIN_PORT || '8787'}`,
      },
    },
  },
  devToolbar: { enabled: false },
});
