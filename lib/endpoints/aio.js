// GET /downloader/aio?url=<link media>
// All-in-one downloader via videodownloadertools.com. Logika bersama di _aio.js.
import { aioEndpoint, AIO_EXAMPLE, viaVdt } from './_aio.js';

export default aioEndpoint({ name: 'aio', via: viaVdt, source: 'videodownloadertools.com', example: AIO_EXAMPLE });
