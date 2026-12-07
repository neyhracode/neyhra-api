// Registry: one file per endpoint. To add an endpoint, create a file here and list it below.
import ping from './ping.js';
import echo from './echo.js';
import shorten from './shorten.js';
import qr from './qr.js';
import linksCreate from './links-create.js';
import linksGet from './links-get.js';
import ytpost from './ytpost.js';
import videoInfo from './video-info.js';
import convert from './convert.js';

export const ROUTES = [ping, echo, shorten, qr, linksCreate, linksGet, ytpost, videoInfo, convert];
export const ENDPOINT_COUNT = ROUTES.length;
