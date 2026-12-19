/**
 * AGILA chat widget (UI only). Messages go through chat-service.js; this file never calls an AI.
 * Motion: panel-slide open/close, icon swap on the toggle, a typing indicator before each
 * answer, and AGILA's words fading in one by one. All of it is instant with reduced motion.
 */
import { config, prefersReducedMotion } from './config.js';
import { icon } from './icons.js';
import { getTrendingQuestions } from './faq-service.js';

const MIN_TYPING_MS = 600;
const STREAM_BUDGET_MS = 2500;   // a long answer still finishes revealing within this

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanBotText(text) {
  return text
    .replace(/\*\*(.*?)\*\*/gs, '$1')
    .replace(/(^|\s)\*\s+(?=\S)/g, '$1• ')
    .replace(/\s+\*{1,3}\s*$/gm, '')
    .replace(/\s+•\s*$/g, '')
    .replace(/\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function createChat({ toggle, toggleIcons, toggleLabel, panel, closeButton, log, form, input, sendButton,
  sendMessage, getBuildingId, onShowOnMap, onOpenChange, onOpenServicesGuide }) {
  const history = [];
  let isOpen = false;
  let greeted = false;
  let pending = false;
  let session = 0;                 // bumped by reset() so old answers are thrown away
  let trendingQuestions = [];
  let trendingQuestionsFailed = false;

  let follow = true;               // false while the greeting shows, so its picture and first line stay in view
  const scrollToEnd = () => { if (follow) log.scrollTop = log.scrollHeight; };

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

  /**
   * AGILA's picture beside a message: two <img> slots in one spot (transitions.dev "icon swap").
   * It fades/scales in when the message appears, and swapPose() cross-fades to a new pose.
   */
  function makeAvatar(pose) {
    const wrap = document.createElement('span');
    wrap.className = 'msg__avatar t-icon-swap';
    wrap.dataset.state = 'b';                       // start on the empty slot, then swap to 'a' = fade in
    for (const slot of ['a', 'b']) {
      const img = new Image();
      img.className = 't-icon';
      img.dataset.iconSlot = slot;
      img.alt = '';                                  // decorative: the message text carries the meaning
      img.decoding = 'async';
      wrap.append(img);
    }
    wrap.querySelector('[data-icon-slot="a"]').src = pose;
    requestAnimationFrame(() => requestAnimationFrame(() => { wrap.dataset.state = 'a'; }));
    return wrap;
  }

  function swapPose(wrap, pose) {
    const next = wrap.dataset.state === 'a' ? 'b' : 'a';
    wrap.querySelector(`[data-icon-slot="${next}"]`).src = pose;
    wrap.dataset.state = next;
  }

  /** A bot message that shows the thinking pose and three dots until the answer is ready. */
  function addTyping() {
    const message = document.createElement('div');
    message.className = 'msg msg--bot';
    const body = document.createElement('div');
    body.className = 'msg__body';
    body.innerHTML = '<span class="typing" role="status" aria-label="AGILA is typing"><i></i><i></i><i></i></span>';
    message.append(makeAvatar(config.poses.thinking), body);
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

    if (!trendingQuestions.length) {
      const note = document.createElement('span');
      note.className = 'chips__note';
      note.setAttribute('role', 'status');
      note.textContent = trendingQuestionsFailed
        ? 'Trending questions could not be loaded.'
        : 'No trending questions available yet.';
      row.append(note);

      if (trendingQuestionsFailed) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'chip';
        retry.textContent = 'Try again';
        retry.addEventListener('click', async () => {
          retry.disabled = true;
          try {
            trendingQuestions = await getTrendingQuestions({ refresh: true });
            trendingQuestionsFailed = false;
            row.replaceWith(chipsRow(onPick));
          } catch (error) {
            console.error('Could not load trending questions:', error);
            retry.disabled = false;
          }
        });
        row.append(retry);
      }
      return row;
    }

    for (const question of trendingQuestions) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = question;
      chip.addEventListener('click', () => {
        if (question === 'How do I get a clearance?' && onOpenServicesGuide) {
          onOpenServicesGuide();
        } else {
          onPick(question);
        }
      });
      row.append(chip);
    }
    return row;
  }

  async function loadTrendingQuestions() {
    try {
      trendingQuestions = await getTrendingQuestions();
      trendingQuestionsFailed = false;
    } catch (error) {
      console.error('Could not load trending questions:', error);
      trendingQuestionsFailed = true;
    }
  }

  /** Fill the typing message with the answer: new pose (cross-fade), dots replaced by the words. */
  async function addBot(text, { message, pose, showOnMap = null, withChips = false, token }) {
    swapPose(message.querySelector('.msg__avatar'), pose);
    const body = message.querySelector('.msg__body');
    const paragraph = document.createElement('p');
    body.replaceChildren(paragraph);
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
      body.append(actions);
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
    const trendingRequest = loadTrendingQuestions();
    const typing = addTyping();
    await wait(MIN_TYPING_MS);
    if (token !== session) return;
    const text = `Hi! I'm ${config.botName}, your campus guide. Ask me where a building or room is, or tap a trending question below.`;
    history.push({ role: 'bot', text });
    follow = false;
    await trendingRequest;
    if (token !== session) return;
    await addBot(text, { message: typing, pose: config.poses.greeting, withChips: true, token });
    log.scrollTop = 0;
  }

  async function send(text) {
    const question = text.trim();
    if (question.length < 2 || pending) return;
    const token = session;
    pending = true;
    follow = true;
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

    pending = false;
    sendButton.disabled = false;
    const answer = cleanBotText(
      reply?.text ?? 'Sorry, I could not answer just now. Please try again in a moment.',
    );
    history.push({ role: 'bot', text: answer });
    // No match on the server (no sources, nothing to show): offer the suggestions again.
    const noMatch = !reply || (!reply.showOnMap && reply.sources.length === 0);
    const trendingRequest = loadTrendingQuestions();
    const { poses } = config;
    const pose = !reply || noMatch ? poses.noAnswer : reply.showOnMap ? poses.show : poses.success;
    if (noMatch) await trendingRequest;
    await addBot(answer, { message: typing, pose, showOnMap: reply?.showOnMap ?? null, withChips: noMatch, token });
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
      follow = true;
      history.length = 0;
      log.replaceChildren();
      input.value = '';
      setOpen(false);
    },
  };
}
