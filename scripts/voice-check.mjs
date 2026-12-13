#!/usr/bin/env node
/**
 * Two real Chrome pages with a fake microphone against the DEPLOYED pair.
 * Checks that remote audio is actually attached to the page and playing.
 */
import puppeteer from 'puppeteer-core';

const WEB = process.argv[2] ?? 'https://skru-production.up.railway.app';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-gpu',
  ],
});

async function makePlayer(identity) {
  const page = await browser.newPage();
  await page.setViewport({ width: 430, height: 932 });
  await page.evaluateOnNewDocument((value) => {
    window.localStorage.setItem('skru.identity.v1', JSON.stringify(value));
  }, identity);
  return page;
}

const click = (page, text) =>
  page.evaluate((needle) => {
    const el = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes(needle));
    el?.click();
    return Boolean(el);
  }, text);

const alice = await makePlayer({ playerId: 'voice-alice', nickname: 'أليس', avatar: '🦊' });
const bob = await makePlayer({ playerId: 'voice-bob', nickname: 'بوب', avatar: '🐺' });

await alice.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
await wait(1500);
await alice.click('#nickname', { clickCount: 3 });
await alice.keyboard.press('Backspace');
await alice.keyboard.type('أليس', { delay: 15 });
await wait(300);
await click(alice, 'التالي');
await wait(600);
await click(alice, 'التالي');
await wait(600);
await click(alice, 'التالي');
await wait(600);
await click(alice, 'إنشاء الغرفة');
await wait(4000);
const code = alice.url().split('/room/')[1];
console.log('room', code);

await wait(6000);
await bob.goto(`${WEB}/room/${code}`, { waitUntil: 'networkidle2' });
await wait(9000);

const probe = (page) =>
  page.evaluate(() => {
    const room = window.__skruVoiceRoom;
    if (!room) return { present: false, ui: document.body.innerText.slice(0, 200) };
    const remoteAudio = [];
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (pub.kind !== 'audio' || !pub.track) continue;
        const els = pub.track.attachedElements ?? [];
        remoteAudio.push({
          identity: p.identity,
          attached: els.length,
          paused: els.map((e) => e.paused),
          muted: els.map((e) => e.muted),
          readyState: els.map((e) => e.readyState),
        });
      }
    }
    return {
      present: true,
      state: room.state,
      micOn: room.localParticipant.isMicrophoneEnabled,
      remotes: room.remoteParticipants.size,
      remoteAudio,
      canPlay: room.canPlaybackAudio,
      audioTags: document.querySelectorAll('audio').length,
    };
  });

const a = await probe(alice);
const b = await probe(bob);
console.log('alice', JSON.stringify(a));
console.log('bob', JSON.stringify(b));

const ok = (label, cond) => console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`);
ok('alice connected to LiveKit', a.present && a.state === 'connected');
ok('bob connected to LiveKit', b.present && b.state === 'connected');
ok('bob sees alice', (b.remotes ?? 0) >= 1);
ok('bob has alice audio attached to the page', (b.remoteAudio ?? []).some((t) => t.attached > 0));
ok('that audio element is playing', (b.remoteAudio ?? []).some((t) => t.attached > 0 && t.paused.every((p) => p === false)));
ok('alice has bob audio attached', (a.remoteAudio ?? []).some((t) => t.attached > 0));
ok('alice microphone published', a.micOn === true);

await browser.close();
