/**
 * AGILA chat widget (UI only). Messages go through chat-service.js; this file never calls an AI.
 * Motion: panel-slide open/close, icon swap on the toggle, a typing indicator before each
 * answer, and AGILA's words fading in one by one. All of it is instant with reduced motion.
 */
import { config, prefersReducedMotion } from './config.js';
import { icon } from './icons.js';

const MIN_TYPING_MS = 600;
const STREAM_BUDGET_MS = 2500;   // a long answer still finishes revealing within this

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createChat({ toggle, toggleIcons, toggleLabel, panel, closeButton, log, form, input, sendButton,
  sendMessage, getBuildingId, onShowOnMap, onOpenChange }) {
  const history = [];
  let isOpen = false;
  let greeted = false;
  let pending = false;
  let session = 0;                 // bumped by reset() so old answers are thrown away

  const scrollToEnd = () => { log.scrollTop = log.scrollHeight; };

  function setOpen(open) {
    if (open === isOpen) return;
    isOpen = open;
    panel.dataset.open = String(open);
    panel.inert = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggleIcons.dataset.state = open ? 'b' : 'a';
    toggleLabel.textContent = open ? 'Close chat' : `Open chat with ${config.botName}`;
    onOpenChange?.(open);
    if (open) scrollToEnd();
  }

  // --- messages --------------------------------------------------------------------------
  function addUser(text) {
    const message = document.createElement('div');
    message.className = 'msg msg--user';
    message.textContent = text;
    log.append(message);
    scrollToEnd();
  }

  function addTyping() {
    const message = document.createElement('div');
    message.className = 'msg msg--bot';
    message.innerHTML = '<span class="typing" role="status" aria-label="AGILA is typing"><i></i><i></i><i></i></span>';
    log.append(message);
    scrollToEnd();
    return message;
  }

  /** Reveal the words one by one (transitions.dev "streaming text"). */
  async function stream(target, text, token) {
    if (prefersReducedMotion()) { target.textContent = text; return; }
    const words = text.split(/\s+/).filter(Boolean);
    const gap = Math.min(45, STREAM_BUDGET_MS / words.length);
    const spans = words.map((word, i) => {
      const span = document.createElement('span');
      span.className = 't-stream-w';
      span.textContent = word;
      target.append(span);
      if (i < words.length - 1) target.append(document.createTextNode(' '));
      return span;
    });
    for (const span of spans) {
      if (token !== session) return;
      span.classList.add('is-in');
      scrollToEnd();
      await wait(gap);
    }
  }

  function chipsRow(onPick) {
    const row = document.createElement('div');
    row.className = 'chips';
    for (const label of config.chips) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = label;
      chip.addEventListener('click', () => onPick(label));
      row.append(chip);
    }
    return row;
  }

  async function addBot(text, { showOnMap = null, withChips = false, token }) {
    const message = document.createElement('div');
    message.className = 'msg msg--bot';
    const paragraph = document.createElement('p');
    message.append(paragraph);
    log.append(message);
    await stream(paragraph, text, token);
    if (token !== session) return;

    if (showOnMap) {
      const actions = document.createElement('div');
      actions.className = 'msg__actions';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.innerHTML = icon('map-pin', { size: 22 });
      button.append(document.createTextNode(`Show ${showOnMap.name} on map`));
      button.addEventListener('click', () => onShowOnMap(showOnMap));
      actions.append(button);
      message.append(actions);
    }
    if (withChips) log.append(chipsRow(send));
    scrollToEnd();
  }

  function removeChips() {
    log.querySelectorAll('.chips').forEach((node) => node.remove());
  }

  // --- flow ------------------------------------------------------------------------------
  async function greet() {
    if (greeted) return;
    greeted = true;
    const token = session;
    const typing = addTyping();
    await wait(MIN_TYPING_MS);
    if (token !== session) return;
    typing.remove();
    const text = `Hi! I'm ${config.botName}, your campus guide. Ask me where a building or room is, or tap a suggestion below.`;
    history.push({ role: 'bot', text });
    await addBot(text, { withChips: true, token });
  }

  async function send(text) {
    const question = text.trim();
    if (question.length < 2 || pending) return;
    const token = session;
    pending = true;
    sendButton.disabled = true;
    removeChips();
    history.push({ role: 'user', text: question });
    addUser(question);
    const typing = addTyping();

    let reply = null;
    try {
      [reply] = await Promise.all([sendMessage(history, { buildingId: getBuildingId() }), wait(MIN_TYPING_MS)]);
    } catch (error) {
      console.error(error);
      await wait(MIN_TYPING_MS);
    }
    if (token !== session) return;       // the kiosk was reset while we waited

    typing.remove();
    pending = false;
    sendButton.disabled = false;
    const answer = reply?.text ?? 'Sorry, I could not answer just now. Please try again in a moment.';
    history.push({ role: 'bot', text: answer });
    // No match on the server (no sources, nothing to show): offer the suggestions again.
    const noMatch = !reply || (!reply.showOnMap && reply.sources.length === 0);
    await addBot(answer, { showOnMap: reply?.showOnMap ?? null, withChips: noMatch, token });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value;
    input.value = '';
    send(text);
  });
  toggle.addEventListener('click', () => setOpen(!isOpen));
  closeButton.addEventListener('click', () => setOpen(false));

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => isOpen,
    greet,
    send,
    /** Idle reset: close, forget the conversation, and be ready to greet again. */
    reset() {
      session++;
      pending = false;
      sendButton.disabled = false;
      greeted = false;
      history.length = 0;
      log.replaceChildren();
      input.value = '';
      setOpen(false);
    },
  };
}
