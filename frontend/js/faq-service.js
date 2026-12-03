import { config } from './config.js';

let trendingQuestionsRequest = null;

async function fetchTrendingQuestions() {
  const endpoint = `${config.apiBase.replace(/\/$/, '')}/faqs/trending?limit=5`;
  const response = await fetch(endpoint);
  if (!response.ok) throw new Error(`Trending FAQ API error ${response.status}`);

  const items = await response.json();
  if (!Array.isArray(items)) throw new Error('Invalid trending FAQ response');

  return items.map((item, index) => {
    if (!item || typeof item.clustered_topic !== 'string' || !item.clustered_topic.trim()) {
      throw new Error(`Invalid trending FAQ item at index ${index}`);
    }
    return item.clustered_topic.trim();
  });
}

export function getTrendingQuestions({ refresh = false } = {}) {
  if (refresh || !trendingQuestionsRequest) {
    trendingQuestionsRequest = fetchTrendingQuestions().catch((error) => {
      trendingQuestionsRequest = null;
      throw error;
    });
  }
  return trendingQuestionsRequest;
}
