// Registry: one file per endpoint. To add an endpoint, create a file here and list it below.
// Set `free: true` on an endpoint to keep it out of the daily quota (the key is still checked).
import ping from './ping.js';
import ytpost from './ytpost.js';

export const ROUTES = [ping, ytpost];
export const ENDPOINT_COUNT = ROUTES.length;
