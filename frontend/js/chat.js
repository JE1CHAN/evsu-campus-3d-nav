/** Chat widget: POST /api/chat, plus clickable trending FAQs. */
const API_BASE = '/api'; // use 'http://127.0.0.1:8000/api' if the frontend runs on Live Server

const form = document.querySelector('#chat-form');
const input = document.querySelector('#chat-input');
const log = document.querySelector('#chat-log');
const trendingList = document.querySelector('#trending-list');

let selectedBuildingId = null; // set when the user picks a building on the map

// building-panel.js announces selections with a CustomEvent.
document.addEventListener('building-selected', (event) => {
  selectedBuildingId = event.detail.id;
});

function addMessage(text, who) {
  const item = document.createElement('li');
  item.className = who;
  item.textContent = text;
  log.append(item);
  item.scrollIntoView({ block: 'nearest' });
}

async function sendQuestion(question) {
  addMessage(question, 'user');
  try {
    const response = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, building_id: selectedBuildingId }),
    });
    if (!response.ok) throw new Error(`API error ${response.status}`);
    const data = await response.json();
    addMessage(data.answer, 'bot');
  } catch (error) {
    console.error(error);
    addMessage('Sorry, I could not answer right now. Please try again.', 'bot');
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const question = input.value.trim();
  if (question.length < 2) return;
  input.value = '';
  sendQuestion(question);
});

async function loadTrending() {
  try {
    const response = await fetch(`${API_BASE}/faqs/trending?limit=5`);
    if (!response.ok) return;
    for (const faq of await response.json()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = faq.clustered_topic;
      button.addEventListener('click', () => sendQuestion(faq.clustered_topic));
      const item = document.createElement('li');
      item.append(button);
      trendingList.append(item);
    }
  } catch (error) {
    console.error(error);
  }
}

loadTrending();
