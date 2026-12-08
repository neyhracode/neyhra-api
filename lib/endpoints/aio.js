// GET /api/downloader/aio?url=<link media>
// All-in-one downloader via vidssave.com. Logika di _aio.js.
import { aioEndpoint, AIO_EXAMPLE, viaVidssave } from './_aio.js';

export default aioEndpoint({ name: 'aio', via: viaVidssave, source: 'vidssave.com', example: AIO_EXAMPLE });
