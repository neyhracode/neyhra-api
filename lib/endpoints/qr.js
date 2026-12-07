// GET /api/qr?text=&size=
import { HttpError } from '../http.js';
import { text } from './_util.js';
export default {
  method: 'GET',
  path: /^qr$/,
  handler: async (ctx) => {
    const t = text(ctx.query.text, 1000, 'text');
    const size = ctx.query.size === undefined ? 256 : Number(ctx.query.size);
    if (!Number.isInteger(size) || size < 64 || size > 1024)
      throw new HttpError(400, 'size must be a whole number from 64 to 1024.');
    const { default: QRCode } = await import('qrcode');
    const image = await QRCode.toDataURL(t, { width: size, margin: 1 });
    return { status: 200, result: { format: 'png', size, image } };
  },
};
