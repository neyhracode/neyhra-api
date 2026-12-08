// GET /api/apk/happymod/catalog?type=games|apps|new&page=1
import { int, oneOf } from './_util.js';
import { CATALOG_TYPES, getCatalog } from './_happymod.js';

export default {
  name: 'happymod/catalog',
  category: 'APK',
  desc: 'HappyMod catalog by type: games, apps or new.',
  codes: ['400', '502'],
  params: [
    { n: 'type', req: 0, opts: CATALOG_TYPES, ph: 'games' },
    { n: 'page', req: 0, t: 'number', ph: '1' },
  ],
  example: {
    status: 200,
    result: {
      source: 'happymod.to', type: 'games', page: 1, url: 'https://happymod.to/game-mod.html', total: 1,
      items: [{ title: 'Game name', slug: 'game-name-mod/com.example.game', packageName: 'com.example.game', url: 'https://happymod.to/game-name-mod/com.example.game/', icon: 'https://example.cdn/icon.png', rating: '4.6', modInfo: 'Unlimited Gems' }],
    },
  },
  run: async (ctx) => ({
    status: 200,
    result: await getCatalog(oneOf(ctx.query.type, 'type', CATALOG_TYPES, 'games'), int(ctx.query.page, 'page', 1, 1, 100)),
  }),
};
