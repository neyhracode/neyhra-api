// GET /api/manga/shinigami/recommendation-lists
import { getRecommendationLists } from './_shinigami.js';

export default {
  name: 'shinigami/recommendation-lists',
  category: 'Manga',
  desc: 'Curated recommendation lists.',
  codes: ['502'],
  params: [],
  example: { status: 200, result: { meta: {}, data: [{ title: 'List title' }] } },
  run: async () => ({ status: 200, result: await getRecommendationLists() }),
};
