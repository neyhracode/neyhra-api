// GET /api/apk/happymod/download?slug=minecraft-mod/com.mojang.minecraftpe
import { appRef, getDownloadLinks } from './_happymod.js';

export default {
  name: 'happymod/download',
  category: 'APK',
  desc: 'HappyMod download links: download page, available versions and a direct APK URL when it can be resolved.',
  codes: ['400', '404', '502'],
  params: [{ n: 'slug', req: 1, ph: 'minecraft-mod/com.mojang.minecraftpe' }],
  example: {
    status: 200,
    result: {
      source: 'happymod.to', title: 'Minecraft', packageName: 'com.mojang.minecraftpe', version: '1.21', size: '800 MB', modInfo: 'Unlocked',
      detailUrl: 'https://happymod.to/minecraft-mod/com.mojang.minecraftpe/', downloadPageUrl: 'https://happymod.to/minecraft-mod/com.mojang.minecraftpe/download.html',
      happymodNetUrl: 'https://happymod.net/minecraft-mod/com.mojang.minecraftpe/', directApkUrl: 'https://example.cdn/minecraft.apk', happyModInstallerUrl: null,
      versions: [{ label: 'Minecraft 1.21', modInfo: 'Unlocked', url: 'https://happymod.net/minecraft-mod/com.mojang.minecraftpe/downloading.html' }], recaptchaProtected: true,
    },
  },
  run: async (ctx) => ({ status: 200, result: await getDownloadLinks(appRef(ctx.query.slug ?? ctx.query.url)) }),
};
