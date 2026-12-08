// GET /downloader/aio2?url=<link media>
// All-in-one downloader via getdl.space. Logika bersama di _aio.js.
import { aioEndpoint, AIO_EXAMPLE, viaGetdl } from './_aio.js';

export default aioEndpoint({ name: 'aio2', via: viaGetdl, source: 'getdl.space', example: AIO_EXAMPLE });
