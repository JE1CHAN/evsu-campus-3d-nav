/**
 * The ONLY place the chat UI talks to the backend.
 *
 *   sendMessage(history, { buildingId }) -> { text, sources, showOnMap }
 *
 * The UI never knows which AI is behind it. The server decides with CHAT_PROVIDER=mock|gemini
 * (see app/config.py), so connecting Gemini later changes nothing in the browser, and the
 * Gemini key never reaches client code.
 *
 * history = [{ role: 'user' | 'bot', text: '...' }, ...]  (the last user message is the question)
 */
import { config } from './config.js';

export async function sendMessage(history, { buildingId = null, signal } = {}) {
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  if (!lastUser) throw new Error('No question to send');

  const response = await fetch(`${config.apiBase}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: lastUser.text, building_id: buildingId }),
    signal,
  });
  if (response.status === 429) {
    const { detail } = await response.json();
    return { text: detail, sources: [], showOnMap: null };
  }
  if (!response.ok) throw new Error(`Chat API error ${response.status}`);

  const data = await response.json();
  return {
    text: data.answer,
    sources: data.sources ?? [],
    showOnMap: data.show_on_map ?? null, // { building_id, object_name, name } or null
  };
}
