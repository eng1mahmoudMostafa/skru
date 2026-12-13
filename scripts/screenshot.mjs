#!/usr/bin/env node
/** Visual check: renders the landing page and a live table, saves PNGs to /downloads. */
import { readFileSync } from 'node:fs';
import { io } from 'socket.io-client';
import puppeteer from 'puppeteer-core';

const SERVER = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
const players = seed.demoPlayers;

const emit = (socket, event, payload) =>
  new Promise((resolve) => {
    if (payload === undefined) socket.emit(event, (result) => resolve(result));
    else socket.emit(event, payload, (result) => resolve(result));
  });

const connect = (profile) =>
  new Promise((resolve, reject) => {
    const socket = io(SERVER, { transports: ['websocket'], forceNew: true });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });

const sockets = [];
for (const profile of players) sockets.push(await connect(profile));
const created = await emit(sockets[0], 'room:create', {
  profile: players[0],
  mode: 'solo',
  settings: { threshold: 100 },
  playerCount: 4,
  privacy: 'private',
  voice: false,
});
if (!created.ok) throw new Error(JSON.stringify(created.error));
const code = created.data.state.code;
for (let i = 1; i < players.length; i++) {
  const joined = await emit(sockets[i], 'room:join', { code, profile: players[i] });
  if (!joined.ok) throw new Error(JSON.stringify(joined.error));
}
for (const socket of sockets) await emit(socket, 'room:ready', { ready: true });
const started = await emit(sockets[0], 'room:start');
if (!started.ok) throw new Error(JSON.stringify(started.error));
console.log('room', code, 'started with', players.length, 'players');

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});

const page = await browser.newPage();
await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2 });
await page.goto(`${WEB}/`, { waitUntil: 'networkidle2' });
await new Promise((resolve) => setTimeout(resolve, 1200));
await page.screenshot({ path: '/downloads/skru-landing.png' });
console.log('saved landing');

await page.setViewport({ width: 430, height: 1200, deviceScaleFactor: 2 });
await page.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
await new Promise((resolve) => setTimeout(resolve, 800));
await page.screenshot({ path: '/downloads/skru-create.png' });
console.log('saved create wizard');

// Play one move so the table shows a drawn card and a live turn.
await emit(sockets[0], 'game:draw');

await page.evaluateOnNewDocument((identity) => {
  window.localStorage.setItem('skru.identity.v1', JSON.stringify(identity));
}, players[0]);
await page.setViewport({ width: 430, height: 1100, deviceScaleFactor: 2 });
await page.goto(`${WEB}/room/${code}`, { waitUntil: 'networkidle2' });
await new Promise((resolve) => setTimeout(resolve, 2500));
await page.screenshot({ path: '/downloads/skru-table.png' });
console.log('saved table');

const text = await page.evaluate(() => document.body.innerText.slice(0, 600));
console.log('--- rendered text ---');
console.log(text);

await browser.close();
for (const socket of sockets) socket.close();
