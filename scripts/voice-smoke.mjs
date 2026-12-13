#!/usr/bin/env node
/**
 * Two-browser voice smoke test against a local LiveKit server (no cloud account).
 *
 *   /tmp/livekit-server --dev --bind 0.0.0.0
 *   LIVEKIT_URL=ws://localhost:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret npm run dev:server
 *
 * Chrome runs with a fake microphone, so this exercises the real publish/subscribe path
 * without a physical device.
 */
import puppeteer from 'puppeteer-core';

const WEB = 'http://localhost:3000';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`);
};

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
    '--disable-software-rasterizer',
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

console.log('step: browser up');
const alice = await makePlayer({ playerId: 'voice-alice', nickname: 'أليس', avatar: '🦊' });
const bob = await makePlayer({ playerId: 'voice-bob', nickname: 'بوب', avatar: '🐺' });

const click = (page, text, exact = true) =>
  page.evaluate(
    (needle, isExact) => {
      const el = [...document.querySelectorAll('button')].find((b) =>
        isExact ? (b.textContent ?? '').trim() === needle : (b.textContent ?? '').includes(needle),
      );
      el?.click();
      return Boolean(el);
    },
    text,
    exact,
  );

// Create the room from Alice through the wizard so both players share one code.
await alice.goto(`${WEB}/create`, { waitUntil: 'networkidle2' });
await wait(700);
await alice.click('#nickname', { clickCount: 3 });
await alice.keyboard.press('Backspace');
await alice.keyboard.type('أليس', { delay: 20 });
await wait(200);
await click(alice, 'التالي');
await wait(400);
await click(alice, 'لعب فردي', false);
await wait(300);
await click(alice, 'التالي');
await wait(300);
await click(alice, 'التالي');
await wait(300);
await click(alice, 'إنشاء الغرفة');
await wait(3000);
console.log('step: wizard done, url', alice.url());
const code = alice.url().split('/room/')[1];
console.log('room', code);

const voiceState = (page) =>
  page.evaluate(() => {
    const room = window.__skruVoiceRoom;
    if (!room) return { present: false, state: 'none' };
    const local = room.localParticipant;
    const pubs = [...local.trackPublications.values()];
    return {
      present: true,
      state: room.state,
      micEnabled: local.isMicrophoneEnabled,
      localAudioTracks: pubs.filter((p) => p.kind === 'audio' && p.track).length,
      remoteCount: room.remoteParticipants.size,
      remoteAudio: [...room.remoteParticipants.values()].reduce(
        (sum, p) => sum + [...p.trackPublications.values()].filter((t) => t.kind === 'audio' && t.track).length,
        0,
      ),
    };
  });

await wait(5000);
console.log('step: reading voice state');
const a1 = await voiceState(alice);
check('alice joined the LiveKit room', a1.state === 'connected', JSON.stringify(a1));
check('alice published a microphone track with the mic open', a1.localAudioTracks === 1 && a1.micEnabled === true);
check(
  'the UI shows the open-mic state',
  await alice.evaluate(() => document.body.innerText.includes('الميك مفتوح')),
);

await bob.goto(`${WEB}/room/${code}`, { waitUntil: 'networkidle2' });
await wait(5000);
const b1 = await voiceState(bob);
const a2 = await voiceState(alice);
check('bob joined the same LiveKit room', b1.state === 'connected', JSON.stringify(b1));
check('bob sees alice as a remote participant', b1.remoteCount === 1, `remote=${b1.remoteCount}`);
check('bob receives alice audio', b1.remoteAudio >= 1, `remoteAudio=${b1.remoteAudio}`);
check('alice sees bob as a remote participant', a2.remoteCount === 1, `remote=${a2.remoteCount}`);

await click(alice, 'اكتم', false);
await wait(1200);
const a3 = await voiceState(alice);
check('mute stops the microphone track', a3.micEnabled === false && a3.localAudioTracks === 0, JSON.stringify(a3));
check('mute shows in the UI', await alice.evaluate(() => document.body.innerText.includes('الميك مكتوم')));
await click(alice, 'شغّل الميك', false);
await wait(1200);
const a4 = await voiceState(alice);
check('unmute publishes the microphone again', a4.micEnabled === true && a4.localAudioTracks === 1);

await alice.goto(`${WEB}/`, { waitUntil: 'networkidle2' });
await wait(1500);
const a5 = await alice.evaluate(() => {
  const room = window.__skruVoiceRoom;
  return room ? { state: room.state } : { state: 'none' };
});
check('leaving the room disconnects voice', a5.state === 'disconnected', JSON.stringify(a5));

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed === 0 ? 0 : 1);
