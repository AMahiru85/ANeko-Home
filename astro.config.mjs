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
    server: {
      proxy: {
        '^/(admin|api)(/|\\?|$)': `http://127.0.0.1:${process.env.ADMIN_PORT || '8787'}`,
      },
    },
  },
  image: {
    remotePatterns: [{ protocol: 'https', hostname: 'iconbu.com', pathname: '/wp-content/uploads/**' }],
  },
  devToolbar: { enabled: false },
  redirects: {
    '/zh': { status: 301, destination: '/' },
    '/about/zh': { status: 301, destination: '/about/' },
    '/travel/zh': { status: 301, destination: '/travel/' },
    '/en/about': { status: 301, destination: '/about/en/' },
    '/en/travel': { status: 301, destination: '/travel/en/' },
    '/en/blog': { status: 301, destination: '/blog/en/' },
    '/en/gallery': { status: 301, destination: '/gallery/en/' },
    '/en/drive': { status: 301, destination: '/drive/en/' },
    '/en/mail': { status: 301, destination: '/mail/en/' },
  },
});
