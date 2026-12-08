// GET /stalk/stalkml?id=<user id>&zone=<zone id>
// Cek nickname dan negara akun Mobile Legends: Bang Bang dari User ID + Zone ID.
import { HttpError, text } from './_util.js';
import { scrapeStalkML } from './_stalkml.js';

export default {
  name: 'stalkml',
  category: 'Stalk',
  desc: 'Look up a Mobile Legends: Bang Bang account (nickname and country) by User ID and Zone ID.',
  codes: ['404', '502'],
  params: [
    { n: 'id', req: 1, ph: '134972929' },
    { n: 'zone', req: 1, ph: '2687' },
  ],
  example: {
    status: 200,
    result: {
      game: 'Mobile Legends: Bang Bang',
      id: '134972929',
      zone: '2687',
      nickname: 'Player Name',
      country: 'Indonesia',
      countryCode: 'ID',
    },
  },
  run: async (ctx) => {
    const id = text(ctx.query.id, 20, 'id').trim();
    const zone = text(ctx.query.zone, 6, 'zone').trim();
    if (!/^\d{3,20}$/.test(id)) throw new HttpError(400, 'id must be 3 to 20 digits.');
    if (!/^\d{1,6}$/.test(zone)) throw new HttpError(400, 'zone must be 1 to 6 digits.');

    // Tiga provider dicek paralel. Timeout dijaga supaya muat di batas waktu function Vercel.
    const r = await scrapeStalkML({ id, zone }, { timeout: 4000, retries: 1 });

    if (r.status === 'failed' || !r.account) {
      const first = String((r.errors && r.errors[0]) || '');
      if (first.startsWith('ACCOUNT_NOT_FOUND')) throw new HttpError(404, 'Account not found. Check the User ID and Zone ID.');
      if (/^(MISSING|INVALID)_/.test(first)) throw new HttpError(400, first.replace(/^[A-Z_]+:\s*/, ''));
      console.error('stalkml failed:', r.errors);
      throw new HttpError(502, 'Could not verify the account right now. Try again in a moment.');
    }

    const a = r.account;
    return {
      status: 200,
      result: {
        game: r.game,
        id: a.id,
        zone: a.zone,
        nickname: a.nickname,
        ...(a.country ? { country: a.country } : {}),
        ...(a.country_code ? { countryCode: a.country_code } : {}),
        ...(r.status === 'partial' ? { warnings: r.errors } : {}),
      },
    };
  },
};
