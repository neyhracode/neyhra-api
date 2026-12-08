// GET /api/apk/happymod/detail?slug=minecraft-mod/com.mojang.minecraftpe
// slug boleh slug lengkap, nama paket, kata kunci, atau link happymod.to.
import { appRef, getApp } from './_happymod.js';

export default {
  name: 'happymod/detail',
  category: 'APK',
  desc: 'Mod details: version, size, mod info, screenshots. Download links are in happymod/download.',
  codes: ['400', '404', '502'],
  params: [{ n: 'slug', req: 1, ph: 'minecraft-mod/com.mojang.minecraftpe' }],
  example: {
    status: 200,
    result: {
      source: 'happymod.to', title: 'Minecraft', slug: 'minecraft-mod/com.mojang.minecraftpe', packageName: 'com.mojang.minecraftpe',
      url: 'https://happymod.to/minecraft-mod/com.mojang.minecraftpe/', icon: 'https://example.cdn/icon.png', version: '1.21', updatedAt: '2026-01-01',
      size: '800 MB', price: 'Free', rating: '4.5', system: 'Android 5.0+', modInfo: 'Unlocked', developer: 'Mojang', category: 'Games',
      description: 'Mod description', screenshots: [], downloadPageUrl: 'https://happymod.to/minecraft-mod/com.mojang.minecraftpe/download.html', happymodNetUrl: null, specs: {}, relatedMods: [],
    },
  },
  run: async (ctx) => ({ status: 200, result: await getApp(appRef(ctx.query.slug ?? ctx.query.url)) }),
};
