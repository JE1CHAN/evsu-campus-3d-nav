import { config } from './config.js';

const CACHE_TTL_MS = 60 * 1000;
let trendingQuestionsRequest = null;
let cachedQuestions = null;
let cachedAt = 0;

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
  const cacheIsFresh = cachedQuestions !== null && Date.now() - cachedAt < CACHE_TTL_MS;
  if (!refresh && cacheIsFresh) return Promise.resolve(cachedQuestions);
  if (!trendingQuestionsRequest) {
    trendingQuestionsRequest = fetchTrendingQuestions()
      .then((questions) => {
        cachedQuestions = questions;
        cachedAt = Date.now();
        return questions;
      })
      .finally(() => {
        trendingQuestionsRequest = null;
      });
  }
  return trendingQuestionsRequest;
}
