// GET /api/anime/mirainime/genres
import { getGenres } from './_mirainime.js';

export default {
  name: 'mirainime/genres',
  category: 'Anime',
  desc: 'All genres (use the slug in mirainime/genre).',
  codes: ['502'],
  params: [],
  example: { status: 200, result: [{ slug: 'action', name: 'Action', url: 'https://mirainime.com/genre/action' }] },
  run: async () => ({ status: 200, result: await getGenres() }),
};
