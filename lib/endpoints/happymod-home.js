// GET /api/apk/happymod/home
import { getHome } from './_happymod.js';

export default {
  name: 'happymod/home',
  category: 'APK',
  desc: 'HappyMod homepage: latest, popular and featured mods.',
  codes: ['502'],
  params: [],
  example: {
    status: 200,
    result: {
      source: 'happymod.to', url: 'https://happymod.to/',
      latest: [{ title: 'App name', slug: 'app-name-mod/com.example.app', packageName: 'com.example.app', url: 'https://happymod.to/app-name-mod/com.example.app/', icon: 'https://example.cdn/icon.png', rating: '4.5', modInfo: 'Unlimited Money' }],
      popular: [], featured: [], sections: {},
    },
  },
  run: async () => ({ status: 200, result: await getHome() }),
};
