// GET /api/stalk/pixiv/user?id=<id atau link profil>
import { ident, getUser } from './_pixiv.js';

export default {
  name: 'pixiv/user',
  category: 'Stalk',
  desc: 'Artist profile: bio, avatar, social links, following count.',
  codes: ['403', '404', '502'],
  params: [{ n: 'id', req: 1, ph: '1234' }],
  example: {
    status: 200,
    result: { id: '1234', name: 'Artist', image: 'https://i.pximg.net/user-profile/img/2026/01/01/00/00/00/1234_50.jpg', url: 'https://www.pixiv.net/users/1234', isPremium: false, isOfficial: false, comment: 'Bio text', webpage: null, social: {}, following: 10, region: 'Japan' },
  },
  run: async (ctx) => ({ status: 200, result: await getUser(ident(ctx.query.id, 'id')) }),
};
