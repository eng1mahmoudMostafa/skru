#!/usr/bin/env node
/**
 * Captures one screenshot per screen of the running app.
 *
 * Requires: server on :4000 with ALLOW_DEV_TOOLS=1, web on :3000, google-chrome.
 * Run a subset with PARTS=1,2,3 (default all).
 *
 * Rooms that need a specific state (a peek, a Swap card, Skru, the summaries, the end screen)
 * are seeded: bots join over Socket.IO and POST /dev/stack puts a chosen card on top of the
 * draw pile. Nothing about the rules or the UI is mocked.
 */
import { mkdirSync } from 'node:fs';
import { io } from 'socket.io-client';
import puppeteer from 'puppeteer-core';

const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = process.env.OUT_DIR ?? '/downloads/shots';
const PARTS = (process.env.PARTS ?? '1,2,3').split(',');
mkdirSync(OUT, { recursive: true });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const emit = (socket, event, payload) =>
  new Promise((resolve) => {
    if (payload === undefined) socket.emit(event, (result) => resolve(result));
    else socket.emit(event, payload, (result) => resolve(result));
  });
const connect = () =>
  new Promise((resolve, reject) => {
    const socket = io(SERVER, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });

const sockets = [];
let botDelay = 0; // ms a bot waits before acting, used to hold a state still for a screenshot
const bot = (profile, options = {}) =>
  connect().then((socket) => {
    sockets.push(socket);
    const { skruChance = 0 } = options;
    const state = { acted: null };
    socket.on('room:state', (snapshot) => {
      const s = snapshot.state;
      if (s.phase !== 'playing' || s.currentPlayerId !== s.viewerId) return;
      const key = `${s.dealInRound}:${s.turnNumber}:${Boolean(s.pendingDrawnCard)}`;
      if (state.acted === key) return;
      state.acted = key;
      void (async () => {
        if (botDelay > 0) await wait(botDelay);
        if (s.pendingDrawnCard) {
          const drawn = s.pendingDrawnCard;
          if (!drawn.specialType && drawn.value <= 5) {
            await emit(socket, 'game:resolve', { action: 'swap', slotIndex: Math.floor(Math.random() * 4) });
          } else {
            await emit(socket, 'game:resolve', { action: 'discard' });
          }
          return;
        }
        if (skruChance > 0 && s.legal.canSkru && Math.random() < skruChance) {
          await emit(socket, 'game:skru');
          return;
        }
        await emit(socket, 'game:draw');
      })();
    });
    return { socket, profile };
  });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--lang=ar'],
});
const page = await browser.newPage();
await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2 });

async function shot(name) {
  await wait(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('saved', name);
}
async function clickText(text, index = 0, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const ok = await page.evaluate(
      (needle, i) => {
        const els = [...document.querySelectorAll('button, a')].filter((el) =>
          (el.textContent ?? '').trim().includes(needle),
        );
        const el = els[i];
        if (!el) return 'missing';
        if (el.disabled) return 'disabled';
        el.click();
        return 'ok';
      },
      text,
      index,
    );
    if (ok === 'ok') {
      await wait(320);
      return;
    }
    await wait(200);
  }
  const dump = await page.evaluate(() => ({
    url: location.href,
    text: document.body.innerText.slice(0, 400).replace(/\n/g, ' | '),
    buttons: [...document.querySelectorAll('button')].map((el) => `${(el.textContent ?? '').trim().slice(0, 20)}:${el.disabled}`),
  }));
  console.log('FAILED CLICK', text, JSON.stringify(dump));
  throw new Error(`clickText failed: ${text}`);
}
async function fill(selector, value) {
  // Real key events: they go through React's own event path, so the state always updates.
  for (let attempt = 0; attempt < 10; attempt++) {
    await page.click(selector, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    if (value) await page.keyboard.type(value, { delay: 20 });
    await wait(200);
    const ok = await page.$eval(selector, (el, v) => el.value === v, value);
    if (ok) return;
  }
  throw new Error(`fill failed: ${selector}`);
}

async function clickAria(prefix, index = 0) {
  const ok = await page.evaluate((needle, i) => {
    const el = [...document.querySelectorAll('[aria-label]')].filter((node) =>
      (node.getAttribute('aria-label') ?? '').startsWith(needle),
    )[i];
    if (!el) return false;
    el.click();
    return true;
  }, prefix, index);
  if (!ok) throw new Error(`clickAria failed: ${prefix}`);
  await wait(300);
}
const setIdentity = (identity) =>
  page.evaluateOnNewDocument((value) => {
    window.localStorage.setItem('skru.identity.v1', JSON.stringify(value));
  }, identity);
async function waitForText(text, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate((needle) => document.body.innerText.includes(needle), text)) return true;
    await wait(250);
  }
  throw new Error(`timeout waiting for: ${text}`);
}
async function waitForGone(text, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await page.evaluate((needle) => document.body.innerText.includes(needle), text))) return true;
    await wait(250);
  }
  return false;
}

async function waitForMyTurn(timeout = 40000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const ready = await page.evaluate(() => {
      const el = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'اسحب');
      return el ? !el.disabled : false;
    });
    if (ready) return true;
    await wait(250);
  }
  throw new Error('timeout waiting for the turn');
}
const codeFromUrl = () => page.url().split('/room/')[1]?.split('?')[0] ?? '';
async function createSoloRoom(nickname) {
  await page.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
  await wait(700);
  await fill('#nickname', nickname);
  await clickText('التالي');
  await clickText('لعب فردي');
  await clickText('التالي');
  await clickText('التالي');
  await clickText('إنشاء الغرفة');
  await waitForText('كود الغرفة');
  return codeFromUrl();
}
async function createTeamsRoom(nickname) {
  await page.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
  await wait(700);
  await fill('#nickname', nickname);
  await clickText('التالي');
  await clickText('لعب بالمجموعات');
  await clickText('التالي');
  await clickText('التالي');
  await clickText('إنشاء الغرفة');
  await waitForText('كود الغرفة');
  return codeFromUrl();
}

/* ---------------------------------------------------------------- part 1 */
if (PARTS.includes('1')) {
  await page.goto(`${WEB}/`, { waitUntil: 'networkidle2' });
  await wait(800);
  await shot('01-landing');

  await clickText('كيف تلعب؟');
  await waitForText('التوزيع');
  await shot('02-rules-modal');
  await page.keyboard.press('Escape');
  await wait(300);

  await page.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
  await wait(500);
  await fill('#nickname', 'محمود');
  await shot('03a-create-identity');
  await clickText('التالي');
  await shot('03b-create-mode');
  await clickText('لعب فردي');
  await clickText('التالي');
  await shot('03c-create-seats');
  await clickText('التالي');
  await shot('03d-create-settings');

  await page.goto(`${WEB}/join`, { waitUntil: 'networkidle2' });
  await wait(500);
  await fill('#code', 'ABC123');
  await shot('04-join-room');

  const soloCode = await createSoloRoom('محمود');
  const soloBots = [];
  for (const [index, nickname] of ['سالم', 'منى', 'هدى'].entries()) {
    const botPlayer = await bot({ playerId: `bot-solo-${index}`, nickname });
    await emit(botPlayer.socket, 'room:join', {
      code: soloCode,
      profile: { playerId: `bot-solo-${index}`, nickname, avatar: ['🐺', '🦊', '🐼'][index] },
    });
    soloBots.push(botPlayer);
  }
  await emit(soloBots[0].socket, 'room:ready', { ready: true });
  await emit(soloBots[1].socket, 'room:ready', { ready: true });
  await wait(900);
  await shot('05-lobby-solo');
  console.log('solo room', soloCode);

  const teamsCode = await createTeamsRoom('محمود');
  for (const [index, nickname] of ['سالم', 'منى', 'هدى'].entries()) {
    const botPlayer = await bot({ playerId: `bot-team-${index}`, nickname });
    await emit(botPlayer.socket, 'room:join', {
      code: teamsCode,
      profile: { playerId: `bot-team-${index}`, nickname, avatar: ['🐺', '🦊', '🐼'][index] },
    });
  }
  await wait(900);
  await shot('06-lobby-teams');
  console.log('teams room', teamsCode);
}

/* ---------------------------------------------------------------- part 2 */
if (PARTS.includes('2')) {
  const soloCode = await createSoloRoom('محمود');
  const soloBots = [];
  for (const [index, nickname] of ['سالم', 'منى', 'هدى'].entries()) {
    const botPlayer = await bot({ playerId: `play-${index}`, nickname });
    await emit(botPlayer.socket, 'room:join', {
      code: soloCode,
      profile: { playerId: `play-${index}`, nickname, avatar: ['🐺', '🦊', '🐼'][index] },
    });
    soloBots.push(botPlayer);
  }
  for (const botPlayer of soloBots) await emit(botPlayer.socket, 'room:ready', { ready: true });
  await clickText('أنا جاهز');
  await wait(400);
  await clickText('بدء اللعبة');
  await waitForText('التوزيعة');
  await waitForMyTurn();
  await waitForGone('البطاقات اللي شفتها', 9000);
  await shot('07-table-turn-clock');

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot('14-table-mobile-390x844');
  await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2 });
  await page.evaluate(() => window.scrollTo(0, 0));

  const stack = async (card) => {
    const response = await fetch(`${SERVER}/dev/stack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: soloCode, card }),
    });
    const body = await response.json();
    if (!body.ok) throw new Error(`stack failed: ${JSON.stringify(body)}`);
  };

  await stack({ rank: '7' });
  await clickText('اسحب');
  await waitForText('شوف بطاقة من عندك');
  await clickText('شوف بطاقة من عندك');
  await clickAria('بطاقتك المقلوبة رقم 3');
  await wait(400);
  await shot('08-peek-overlay');
  await waitForGone('البطاقات اللي شفتها', 9000);

  await waitForMyTurn();
  await stack({ specialType: 'swap' });
  await clickText('اسحب');
  await waitForText('مبادلة مع خصم');
  await clickText('مبادلة مع خصم');
  await clickAria('بطاقتك', 0);
  await wait(300);
  await shot('09-special-swap-picker');
  await clickAria('بطاقة مقلوبة عند');
  await wait(500);

  await waitForMyTurn();
  botDelay = 3000;
  await clickText('سكرو');
  await waitForText('قال سكرو');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot('10-skru-called');
  botDelay = 0;

  await waitForText('نتيجة التوزيعة', 45000);
  await shot('11-deal-scoring');
}

/* ---------------------------------------------------------------- part 3 */
if (PARTS.includes('3')) {
  // A fresh browser has no identity: join as a spectator so the summaries are visible.
  await setIdentity({ playerId: 'spectator-1', nickname: 'مشاهد', avatar: '🦊' });
  const playRound = async (threshold, label) => {
    const players = ['أحمد', 'سالم', 'منى', 'هدى'];
    const team = [];
    for (let i = 0; i < 4; i++) {
      team.push(await bot({ playerId: `${label}-${i}`, nickname: players[i] }, { skruChance: 0.4 }));
    }
    const created = await emit(team[0].socket, 'room:create', {
      profile: { playerId: `${label}-0`, nickname: players[0], avatar: '🦅' },
      mode: 'solo',
      settings: { threshold },
      playerCount: 4,
      privacy: 'private',
      voice: false,
    });
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    const code = created.data.state.code;
    for (let i = 1; i < 4; i++) {
      await emit(team[i].socket, 'room:join', {
        code,
        profile: { playerId: `${label}-${i}`, nickname: players[i], avatar: '🦁' },
      });
    }
    for (const player of team) await emit(player.socket, 'room:ready', { ready: true });
    let advancing = false;
    team[0].socket.on('room:state', async (snapshot) => {
      if (snapshot.state.phase !== 'deal_scoring' || advancing) return;
      advancing = true;
      await wait(300);
      await emit(team[0].socket, 'game:next');
      advancing = false;
    });
    await emit(team[0].socket, 'room:start');
    return code;
  };

  // Round summary needs a round that does not end the game, so retry if the totals cross 200.
  let roundShot = false;
  for (let attempt = 0; attempt < 3 && !roundShot; attempt++) {
    const code = await playRound(200, `round${attempt}`);
    console.log('round room', code);
    await page.goto(`${WEB}/room/${code}`, { waitUntil: 'networkidle2' });
    try {
      await waitForText('نتيجة الجولة', 25000);
      await shot('12-round-summary');
      roundShot = true;
    } catch {
      console.log('round', attempt, 'ended the game instead, retrying');
    }
  }
  if (!roundShot) console.log('WARN: round summary not captured');

  const endCode = await playRound(50, 'end');
  console.log('end room', endCode);
  await page.goto(`${WEB}/room/${endCode}`, { waitUntil: 'networkidle2' });
  await waitForText('خلصت اللعبة', 60000);
  await shot('13-game-end');
}

/* ---------------------------------------- part 4: the effect text on cards */
if (PARTS.includes('4')) {
  const soloCode = await createSoloRoom('محمود');
  const soloBots = [];
  for (const [index, nickname] of ['سالم', 'منى', 'هدى'].entries()) {
    const botPlayer = await bot({ playerId: `fx-${index}`, nickname });
    await emit(botPlayer.socket, 'room:join', {
      code: soloCode,
      profile: { playerId: `fx-${index}`, nickname, avatar: ['🐺', '🦊', '🐼'][index] },
    });
    soloBots.push(botPlayer);
  }
  for (const botPlayer of soloBots) await emit(botPlayer.socket, 'room:ready', { ready: true });
  await clickText('أنا جاهز');
  await wait(400);
  await clickText('بدء اللعبة');
  await waitForText('التوزيعة');
  await waitForMyTurn();
  await waitForGone('البطاقات اللي شفتها', 9000);

  const stack = async (card) => {
    const response = await fetch(`${SERVER}/dev/stack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: soloCode, card }),
    });
    const body = await response.json();
    if (!body.ok) throw new Error(`stack failed: ${JSON.stringify(body)}`);
  };

  const placeInHand = async (card, slotIndex, name) => {
    await stack(card);
    await clickText('اسحب');
    await waitForText('بدّل المسحوبة');
    await clickText('بدّل المسحوبة');
    await clickAria('بطاقتك', slotIndex);
    await wait(700);
    await waitForMyTurn();
    await waitForGone('البطاقات اللي شفتها', 9000);
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await page.evaluate(() => {
      document.querySelector('[aria-label="بطاقاتك"]')?.scrollIntoView({ block: 'center' });
    });
    await wait(400);
    await shot(name);
    await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2 });
  };

  await placeInHand({ specialType: 'eye_master' }, 0, '15-card-effect-eye-master');
  await placeInHand({ rank: '7' }, 1, '16-card-effect-7');
  await placeInHand({ rank: '9' }, 2, '17-card-effect-9');
}

await browser.close();
for (const socket of sockets) socket.close();
console.log('done ->', OUT);
