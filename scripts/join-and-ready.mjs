#!/usr/bin/env node
/**
 * Join one room as a second player and stay ready, so a browser host can start a game.
 *   node scripts/join-and-ready.mjs <serverUrl> <roomCode> <nickname>
 */
import { io } from 'socket.io-client';

const [serverUrl, code, nickname] = process.argv.slice(2);
const profile = { playerId: `helper-${Math.random().toString(36).slice(2, 8)}`, nickname, avatar: '🐺' };

const socket = io(serverUrl, { transports: ['websocket'], auth: profile });
const emit = (event, payload) =>
  new Promise((resolve) => {
    if (payload === undefined) socket.emit(event, (result) => resolve(result));
    else socket.emit(event, payload, (result) => resolve(result));
  });

socket.on('connect', async () => {
  const joined = await emit('room:join', { code, profile });
  console.log('join', JSON.stringify(joined.ok ? { ok: true, players: joined.data.state.players.length } : joined));
  const ready = await emit('room:ready', { ready: true });
  console.log('ready', JSON.stringify(ready));
});

socket.on('room:state', (snapshot) => {
  const state = snapshot.state;
  if (state.phase === 'playing' && state.currentPlayerId === state.viewerId) {
    const legal = state.legal;
    if (legal.awaitingResolution) {
      void emit('game:resolve', { action: 'discard' });
    } else if (legal.canPlayMatch && legal.matchingSlots.length > 0) {
      void emit('game:match', { slotIndex: legal.matchingSlots[0] });
    } else if (legal.canTakeCenterIntoHand) {
      void emit('game:take-center');
    }
  }
});
