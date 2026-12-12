import { createLucideIcon, Mail } from '@lucide/vue';

export const CONTACT_ICONS = {
  email: Mail,
  telegram: createLucideIcon('Telegram', [
    ['path', { d: 'M20.4 3.1C18.9 3.3 8.8 7.6 3.2 10.1C1.7 10.8 1.9 11.6 3.2 12L7 13.2Q9.3 13.9 11.1 15.1L16.8 19C18.5 20.1 19.4 19.5 19.8 17.7C20.4 14.2 21.6 7.1 21.8 4.7Q22 2.9 20.4 3.1Z' }],
    ['path', { d: 'M9.9 14.4 15.4 9.2' }],
  ]),
  bilibili: createLucideIcon('Bilibili', [
    ['rect', { x: 2, y: 7, width: 20, height: 13.5, rx: 2.8 }],
    ['path', { d: 'M6.3 3.5 9.8 7m4.4 0 3.5-3.5M7.8 13v2.1m8.4-2.1v2.1' }],
  ]),
};
