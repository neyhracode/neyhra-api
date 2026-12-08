// GET /api/apk/happymod/search?q=minecraft&page=1
import { text, int } from './_util.js';
import { search } from './_happymod.js';

export default {
  name: 'happymod/search',
  category: 'APK',
  desc: 'Search mods on HappyMod.',
  codes: ['400', '502'],
  params: [
    { n: 'q', req: 1, ph: 'minecraft' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: {
    status: 200,
    result: {
      source: 'happymod.to', query: 'minecraft', page: 1, url: 'https://happymod.to/search.html?q=minecraft', total: 1,
      items: [{ title: 'Minecraft', slug: 'minecraft-mod/com.mojang.minecraftpe', packageName: 'com.mojang.minecraftpe', url: 'https://happymod.to/minecraft-mod/com.mojang.minecraftpe/', icon: 'https://example.cdn/icon.png', rating: '4.5', modInfo: 'Unlocked' }],
    },
  },
  run: async (ctx) => ({
    status: 200,
    result: await search(text(ctx.query.q, 100, 'q').trim(), int(ctx.query.page, 'page', 1, 1, 100)),
  }),
};
