#!/usr/bin/env node
/**
 * Headless proof that a full round works end to end over Socket.IO.
 *
 * Four clients create/join one room, ready up, start, and play legal moves until
 * the 4th deal is scored. Every card value, peek and score comes from the server.
 *
 *   node scripts/demo-round.mjs [serverUrl]
 */
import { readFileSync } from 'node:fs';
import { io } from 'socket.io-client';

const serverUrl = process.argv[2] ?? process.env.SERVER_URL ?? 'http://localhost:4000';
const seed = JSON.parse(readFileSync(new URL('../data/seed.json', import.meta.url), 'utf8'));
const players = seed.demoPlayers;
const config = seed.demoRoom;

const log = (...args) => console.log(...args);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(profile) {
  const socket = io(serverUrl, { transports: ['websocket'], forceNew: true, auth: profile });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function emit(socket, event, payload) {
  return new Promise((resolve) => {
    if (payload === undefined) socket.emit(event, (result) => resolve(result));
    else socket.emit(event, payload, (result) => resolve(result));
  });
}

const clients = new Map(); // playerId -> { socket, snapshot, acted }
let roomCode = null;
let finished = false;
let failures = 0;

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

async function act(client) {
  const { socket, snapshot } = client;
  const state = snapshot.state;
  if (state.phase !== 'playing' || state.currentPlayerId !== state.viewerId) return;
  const legal = state.legal;
  const key = `${state.dealInRound}:${state.turnNumber}:${Boolean(state.pendingDrawnCard)}`;
  if (client.acted === key) return;
  client.acted = key;

  if (legal.awaitingResolution && state.pendingDrawnCard) {
    const drawn = state.pendingDrawnCard;
    const others = state.players.filter((player) => player.handCount > 0 && player.id !== state.viewerId);
    const slot = Math.floor(Math.random() * Math.max(1, state.mySlots.length));
    if (drawn.specialType === 'basra' && Math.random() < 0.5) {
      await emit(socket, 'game:resolve', { action: 'basra', slotIndex: slot });
    } else if (drawn.specialType === 'take_give') {
      await emit(socket, 'game:command', { kind: 'take_give', mySlot: slot, targetPlayerId: pickRandom(others).id });
    } else if (drawn.specialType === 'give_only') {
      await emit(socket, 'game:command', { kind: 'give_only', mySlot: slot, targetPlayerId: pickRandom(others).id });
    } else if (drawn.rank === '7' || drawn.rank === '8') {
      await emit(socket, 'game:command', { kind: 'peek_own', slotIndex: slot });
    } else if (drawn.rank === '9' || drawn.rank === '10') {
      await emit(socket, 'game:command', { kind: 'peek_other', targetPlayerId: pickRandom(others).id, slotIndex: 0 });
    } else if (drawn.specialType === 'eye_master') {
      await emit(socket, 'game:command', { kind: 'eye_master_all' });
    } else if (drawn.specialType === 'swap') {
      await emit(socket, 'game:command', { kind: 'swap_players', mySlot: slot, targetPlayerId: pickRandom(others).id, targetSlot: 0 });
    } else if (Math.random() < 0.5) {
      await emit(socket, 'game:resolve', { action: 'discard' });
    } else {
      await emit(socket, 'game:resolve', { action: 'swap', slotIndex: slot });
    }
    return;
  }

  if (legal.canSkru && Math.random() < 0.25) {
    await emit(socket, 'game:skru');
    return;
  }
  // New turn model: match the centre, otherwise take it; drawing is the extra option.
  if (legal.canPlayMatch && legal.matchingSlots.length > 0 && Math.random() < 0.7) {
    await emit(socket, 'game:match', { slotIndex: pickRandom(legal.matchingSlots) });
    return;
  }
  if (legal.canTakeCenterIntoHand) {
    await emit(socket, 'game:take-center');
    return;
  }
  if (legal.canDraw) await emit(socket, 'game:draw');
}

async function onState(client, snapshot) {
  client.snapshot = snapshot;
  const state = snapshot.state;
  if (state.code) roomCode = state.code;

  if (state.phase === 'deal_scoring' && client.isHost) {
    log(
      `\n— deal ${state.dealInRound}/4 scored —`,
      Object.entries(state.lastDealResult.breakdown.dealScores)
        .map(([id, score]) => `${nameOf(snapshot, id)}=${score}`)
        .join('  '),
    );
    await wait(150);
    if (client.isHost) await emit(client.socket, 'game:next');
    return;
  }
  if (state.phase === 'round_summary' || state.phase === 'ended') {
    if (finished) return;
    finished = true;
    printSummary(snapshot);
    process.exit(failures > 0 ? 1 : 0);
  }
  await act(client);
}

function nameOf(snapshot, id) {
  return snapshot.state.players.find((player) => player.id === id)?.nickname ?? id;
}

function printSummary(snapshot) {
  const state = snapshot.state;
  const result = state.lastRoundResult;
  log('\n================ ROUND SUMMARY ================');
  if (!result) {
    log('no round result');
    failures += 1;
    return;
  }
  log('round scores:', result.breakdown.roundScores);
  log('lowest:', result.breakdown.lowest, '→ winners:', result.breakdown.winners.map((id) => nameOf(snapshot, id)).join(', '));
  log('added to game totals:', result.breakdown.added);
  for (const player of state.players) {
    log(`  ${player.nickname.padEnd(6)} round=${result.breakdown.roundScores[player.id]}  game total=${player.score}`);
  }
  log('phase:', state.phase);
  const history = Object.keys(state.scoreHistory?.['1'] ?? {}).sort();
  log('deals recorded in round 1:', history.join(', '));
  if (history.length !== 4) {
    log('FAIL: expected 4 deals in the round');
    failures += 1;
  }
  log('==============================================');
}

async function main() {
  log(`connecting ${players.length} clients to ${serverUrl}`);
  for (const profile of players) {
    const socket = await connect(profile);
    const client = { socket, snapshot: null, acted: null, isHost: false, profile };
    clients.set(profile.playerId, client);
    socket.on('room:state', (snapshot) => {
      void onState(client, snapshot);
    });
    socket.on('error', (error) => log('[error]', error));
    socket.on('room:closed', ({ reason }) => log('[closed]', reason));
  }

  const host = clients.get(players[0].playerId);
  const created = await emit(host.socket, 'room:create', {
    profile: players[0],
    ...config,
  });
  if (!created.ok) throw new Error(`create failed: ${JSON.stringify(created.error)}`);
  roomCode = created.data.state.code;
  host.isHost = true;
  log('room code:', roomCode);

  for (const profile of players.slice(1)) {
    const result = await emit(clients.get(profile.playerId).socket, 'room:join', { code: roomCode, profile });
    if (!result.ok) throw new Error(`join failed for ${profile.nickname}: ${JSON.stringify(result.error)}`);
  }

  for (const [playerId, client] of clients) {
    const result = await emit(client.socket, 'room:ready', { ready: true });
    if (!result.ok) throw new Error(`ready failed for ${playerId}: ${JSON.stringify(result.error)}`);
  }

  const started = await emit(host.socket, 'room:start');
  if (!started.ok) throw new Error(`start failed: ${JSON.stringify(started.error)}`);
  log('game started');

  setTimeout(() => {
    log('TIMEOUT: the round did not finish in 90s');
    process.exit(1);
  }, 90_000);
}

main().catch((error) => {
  console.error('demo failed:', error);
  process.exit(1);
});
