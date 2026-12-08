// GET /downloader/aio3?url=<link media>
// All-in-one downloader via vidssave.com. Logika bersama di _aio.js.
import { aioEndpoint, AIO_EXAMPLE, viaVidssave } from './_aio.js';

export default aioEndpoint({ name: 'aio3', via: viaVidssave, source: 'vidssave.com', example: AIO_EXAMPLE });
