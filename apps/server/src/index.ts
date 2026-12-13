import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { AccessToken } from 'livekit-server-sdk';
import {
  RuleError,
  advance,
  buildDeck,
  autoPlay,
  callSkru,
  drawCard,
  noteSilentViolation,
  resolveDraw,
  startGame,
  playMatch,
  takeCenter,
  takeCenterIntoHand,
  useCommand,
  type Ack,
  type AckError,
  type ChatMessage,
  type ClientToServerEvents,
  type CreateRoomPayload,
  type JoinRoomPayload,
  type PublicRoomSummary,
  type ServerToClientEvents,
} from '@skru/rules-engine';
import { config, livekitConfigured } from './config.js';
import { Room, RoomManager } from './rooms.js';
import { createStore } from './store.js';

const store = createStore();
const rooms = new RoomManager(store);

const app = express();
app.use(cors({ origin: config.webOrigins, credentials: true }));
app.use(express.json({ limit: '32kb' }));

app.get('/health', (_request, response) => {
  response.json({
    ok: true,
    store: rooms.storeKind,
    livekit: livekitConfigured,
    rooms: rooms.all().length,
    uptimeSec: Math.round(process.uptime()),
  });
});

/** Voice: the browser asks for a LiveKit token here. Without keys it says so and the client stays text-only. */
app.post('/api/voice/token', async (request, response) => {
  const { roomCode, playerId, nickname } = request.body ?? {};
  if (!roomCode || !playerId) {
    response.status(400).json({ enabled: false, reason: 'missing roomCode or playerId' });
    return;
  }
  const room = await rooms.get(String(roomCode));
  if (!room) {
    response.status(404).json({ enabled: false, reason: 'room not found' });
    return;
  }
  if (!room.voiceEnabled) {
    response.json({ enabled: false, reason: 'voice disabled for this room' });
    return;
  }
  if (!livekitConfigured) {
    response.json({
      enabled: false,
      reason: 'LiveKit is not configured on this server (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET)',
    });
    return;
  }
  const token = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, {
    identity: String(playerId),
    name: String(nickname ?? 'لاعب'),
    ttl: '6h',
  });
  token.addGrant({
    room: `skru-${room.state.code}`,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  response.json({ enabled: true, url: config.livekit.url, token: await token.toJwt(), room: `skru-${room.state.code}` });
});

/**
 * Dev-only helper used by scripts/capture-screens.mjs to put a known card on top of the
 * draw pile, so a screenshot can show a specific special card. Off unless ALLOW_DEV_TOOLS=1.
 */
if (process.env.ALLOW_DEV_TOOLS === '1') {
  app.post('/dev/stack', async (request, response) => {
    const { roomCode, card } = request.body ?? {};
    const room = await rooms.get(String(roomCode ?? ''));
    if (!room) {
      response.status(404).json({ ok: false, error: 'room not found' });
      return;
    }
    const wanted = buildDeck().find(
      (candidate) =>
        (card?.rank && candidate.rank === card.rank) ||
        (card?.specialType && candidate.specialType === card.specialType),
    );
    if (!wanted) {
      response.status(400).json({ ok: false, error: 'unknown card' });
      return;
    }
    await withLock(room, async () => {
      room.state.deck.push(wanted);
      await rooms.save(room);
    });
    response.json({ ok: true, card: wanted });
  });
  console.log('[skru] dev tools ON: POST /dev/stack');
}

interface SocketData {
  playerId?: string;
  roomCode?: string;
  spectator?: boolean;
}

const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(server, {
  cors: { origin: config.webOrigins, credentials: true },
});

function fail(ack: unknown, code: string, message: string) {
  (ack as ((result: Ack<never>) => void) | undefined)?.({ ok: false, error: { code, message } });
}

function ok(ack: unknown) {
  (ack as ((result: Ack<undefined>) => void) | undefined)?.({ ok: true, data: undefined });
}

function toAckError(error: unknown): AckError {
  if (error instanceof RuleError) return { code: error.code, message: error.message };
  const message = error instanceof Error ? error.message : 'خطأ غير معروف';
  return { code: 'internal_error', message };
}

function broadcast(room: Room) {
  for (const player of room.state.players) {
    const socketId = room.sockets.get(player.id);
    if (socketId) io.to(socketId).emit('room:state', room.snapshotFor(player.id));
  }
  for (const spectator of room.spectators) {
    const socketId = room.spectatorSockets.get(spectator.id);
    if (socketId) io.to(socketId).emit('room:state', room.snapshotFor(spectator.id));
  }
}

function clearTimers(room: Room) {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
}

/**
 * One clock per room, chosen by phase:
 *  - playing: the turn clock; auto-plays the current player
 *  - deal_scoring / round_summary: the summary clock, then the next deal or round
 */
function armTimer(room: Room, overrideMs?: number) {
  clearTimers(room);
  const { state } = room;
  if (state.phase === 'playing' && state.currentPlayerId) {
    const currentId = state.currentPlayerId;
    const player = state.players.find((candidate) => candidate.id === currentId);
    const delay =
      overrideMs ?? (player && !player.connected ? config.disconnectGraceMs : state.settings.turnTimerSec * 1000);
    room.timer = setTimeout(() => {
      void withLock(room, async () => {
        if (room.state.phase !== 'playing' || room.state.currentPlayerId !== currentId) return;
        autoPlay(room.state, currentId);
        await afterAction(room);
      });
    }, Math.max(1000, delay));
    return;
  }
  if (state.phase === 'deal_scoring' || state.phase === 'round_summary') {
    const delay = state.phase === 'deal_scoring' ? config.dealSummaryMs : config.roundSummaryMs;
    room.timer = setTimeout(() => {
      void withLock(room, async () => {
        if (room.state.phase !== 'deal_scoring' && room.state.phase !== 'round_summary') return;
        advance(room.state);
        await afterAction(room);
      });
    }, delay);
  }
}

async function afterAction(room: Room) {
  await rooms.save(room);
  broadcast(room);
  armTimer(room);
}

/** Every mutation of a room runs through this queue: Socket.IO is async, two moves can land together. */
async function withLock<T>(room: Room, work: () => Promise<T> | T): Promise<T> {
  const run = room.lock.then(work, work);
  room.lock = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function roomOf(socket: { data: SocketData }): Promise<Room | null> {
  if (!socket.data.roomCode) return null;
  return rooms.get(socket.data.roomCode);
}

io.on('connection', (socket) => {
  socket.on('room:create', async (payload, ack) => {
    try {
      const nickname = String(payload?.profile?.nickname ?? '').trim();
      if (nickname.length < 2 || nickname.length > 16) {
        fail(ack, 'bad_nickname', 'الاسم لازم يكون من 2 لـ 16 حرف');
        return;
      }
      const room = await rooms.create({ ...payload, profile: { ...payload.profile, nickname } });
      socket.data.playerId = payload.profile.playerId;
      socket.data.roomCode = room.state.code;
      socket.data.spectator = false;
      room.sockets.set(payload.profile.playerId, socket.id);
      socket.join(room.state.code);
      await rooms.save(room);
      ack({ ok: true, data: room.snapshotFor(payload.profile.playerId) });
    } catch (error) {
      ack({ ok: false, error: toAckError(error) });
    }
  });

  socket.on('room:join', async (payload: JoinRoomPayload, ack) => {
    try {
      const room = await rooms.get(payload?.code ?? '');
      if (!room) {
        ack({ ok: false, error: { code: 'room_not_found', message: 'الغرفة مش موجودة أو انتهت' } });
        return;
      }
      const nickname = String(payload.profile?.nickname ?? '').trim();
      if (nickname.length < 2 || nickname.length > 16) {
        ack({ ok: false, error: { code: 'bad_nickname', message: 'الاسم لازم يكون من 2 لـ 16 حرف' } });
        return;
      }
      await withLock(room, async () => {
        const existing = room.state.players.find((player) => player.id === payload.profile.playerId);
        if (existing) {
          existing.connected = true;
          room.sockets.set(existing.id, socket.id);
          socket.data.playerId = existing.id;
          socket.data.roomCode = room.state.code;
          socket.data.spectator = false;
          socket.join(room.state.code);
          await afterAction(room);
          ack({ ok: true, data: room.snapshotFor(existing.id) });
          return;
        }
        if (room.state.phase !== 'lobby' || room.isFull()) {
          if (!room.spectators.some((spectator) => spectator.id === payload.profile.playerId)) {
            room.spectators.push({ id: payload.profile.playerId, nickname, avatar: payload.profile.avatar });
          }
          room.spectatorSockets.set(payload.profile.playerId, socket.id);
          socket.data.playerId = payload.profile.playerId;
          socket.data.roomCode = room.state.code;
          socket.data.spectator = true;
          socket.join(room.state.code);
          await afterAction(room);
          ack({ ok: true, data: room.snapshotFor(payload.profile.playerId) });
          return;
        }
        const seat = room.nextSeat();
        room.state.players.push({
          id: payload.profile.playerId,
          nickname,
          avatar: payload.profile.avatar,
          seat,
          team: null,
          ready: false,
          connected: true,
          score: 0,
          roundScore: 0,
          dealScore: 0,
          forfeitDeal: false,
        });
        room.state.players.sort((a, b) => a.seat - b.seat);
        room.assignTeams();
        room.sockets.set(payload.profile.playerId, socket.id);
        socket.data.playerId = payload.profile.playerId;
        socket.data.roomCode = room.state.code;
        socket.data.spectator = false;
        socket.join(room.state.code);
        await afterAction(room);
        ack({ ok: true, data: room.snapshotFor(payload.profile.playerId) });
      });
    } catch (error) {
      ack({ ok: false, error: toAckError(error) });
    }
  });

  socket.on('room:resume', async (payload, ack) => {
    try {
      const room = await rooms.get(payload?.code ?? '');
      if (!room) {
        ack({ ok: false, error: { code: 'room_not_found', message: 'الغرفة مش موجودة أو انتهت' } });
        return;
      }
      const player = room.state.players.find((candidate) => candidate.id === payload.playerId);
      const spectator = room.spectators.find((candidate) => candidate.id === payload.playerId);
      if (!player && !spectator) {
        ack({ ok: false, error: { code: 'not_in_room', message: 'مش موجود في الغرفة دي' } });
        return;
      }
      await withLock(room, async () => {
        if (player) {
          player.connected = true;
          room.sockets.set(player.id, socket.id);
          socket.data.spectator = false;
        } else if (spectator) {
          room.spectatorSockets.set(spectator.id, socket.id);
          socket.data.spectator = true;
        }
        socket.data.playerId = payload.playerId;
        socket.data.roomCode = room.state.code;
        socket.join(room.state.code);
        await afterAction(room);
        ack({ ok: true, data: room.snapshotFor(payload.playerId) });
      });
    } catch (error) {
      ack({ ok: false, error: toAckError(error) });
    }
  });

  socket.on('room:list', async (ack) => {
    try {
      const rows = await rooms.listPublic();
      ack({ ok: true, data: rows as PublicRoomSummary[] });
    } catch (error) {
      ack({ ok: false, error: toAckError(error) });
    }
  });

  socket.on('room:ready', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      const player = room.state.players.find((candidate) => candidate.id === socket.data.playerId);
      if (!player) return fail(ack, 'not_in_room', 'مش لاعب في الغرفة');
      player.ready = Boolean(payload.ready);
      await afterAction(room);
      ok(ack);
    });
  });

  socket.on('room:start', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        if (room.hostId !== socket.data.playerId) throw new RuleError('not_host', 'بس الهوست يقدر يبدأ');
        if (room.state.players.length !== room.capacity) {
          throw new RuleError('seats_not_full', `المقاعد لازم تكتمل (${room.state.players.length}/${room.capacity})`);
        }
        if (!room.state.players.every((player) => player.ready)) {
          throw new RuleError('not_all_ready', 'في لاعبين لسه مش جاهزين');
        }
        room.assignTeams();
        startGame(room.state);
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('room:kick', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      if (room.hostId !== socket.data.playerId) return fail(ack, 'not_host', 'بس الهوست يطرد');
      if (room.state.phase !== 'lobby') return fail(ack, 'wrong_phase', 'مينفعش تطرد بعد بدء اللعبة');
      const index = room.state.players.findIndex((player) => player.id === payload.playerId);
      if (index < 0) return fail(ack, 'not_in_room', 'اللاعب مش موجود');
      const [removed] = room.state.players.splice(index, 1);
      const socketId = room.sockets.get(removed.id);
      if (socketId) {
        io.to(socketId).emit('room:closed', { reason: 'تم طردك من الغرفة' });
        room.sockets.delete(removed.id);
      }
      room.assignTeams();
      await afterAction(room);
      ok(ack);
    });
  });

  socket.on('room:move', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      if (room.hostId !== socket.data.playerId) return fail(ack, 'not_host', 'بس الهوست يوزّع الفرق');
      if (room.state.mode !== 'teams') return fail(ack, 'wrong_mode', 'الغرفة فردية');
      if (room.state.phase !== 'lobby') return fail(ack, 'wrong_phase', 'مينفعش بعد البدء');
      const player = room.state.players.find((candidate) => candidate.id === payload.playerId);
      if (!player) return fail(ack, 'not_in_room', 'اللاعب مش موجود');
      player.team = payload.team;
      await afterAction(room);
      ok(ack);
    });
  });

  socket.on('room:leave', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      const playerId = socket.data.playerId;
      const index = room.state.players.findIndex((player) => player.id === playerId);
      if (index >= 0) {
        if (room.state.phase === 'lobby') room.state.players.splice(index, 1);
        else room.state.players[index].connected = false;
      }
      room.spectators = room.spectators.filter((spectator) => spectator.id !== playerId);
      room.sockets.delete(playerId ?? '');
      room.spectatorSockets.delete(playerId ?? '');
      socket.leave(room.state.code);
      if (room.hostId === playerId) room.migrateHost();
      socket.data.roomCode = undefined;
      if (room.state.players.length === 0) await rooms.remove(room.state.code);
      else await afterAction(room);
      ok(ack);
    });
  });

  socket.on('game:draw', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        const card = drawCard(room.state, socket.data.playerId ?? '');
        await afterAction(room);
        ack({ ok: true, data: { card } });
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:resolve', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        resolveDraw(room.state, socket.data.playerId ?? '', payload);
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:center', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        takeCenter(room.state, socket.data.playerId ?? '', Number(payload.slotIndex));
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:match', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        playMatch(room.state, socket.data.playerId ?? '', Number(payload.slotIndex));
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:take-center', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        takeCenterIntoHand(room.state, socket.data.playerId ?? '');
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:command', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        useCommand(room.state, socket.data.playerId ?? '', payload);
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:skru', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        callSkru(room.state, socket.data.playerId ?? '');
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('game:next', async (ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    await withLock(room, async () => {
      try {
        advance(room.state);
        await afterAction(room);
        ok(ack);
      } catch (error) {
        const info = toAckError(error);
        fail(ack, info.code, info.message);
      }
    });
  });

  socket.on('chat:send', async (payload, ack) => {
    const room = await roomOf(socket);
    if (!room) return fail(ack, 'no_room', 'مش في غرفة');
    const playerId = socket.data.playerId ?? '';
    const player = room.state.players.find((candidate) => candidate.id === playerId);
    const text = String(payload?.text ?? '').trim().slice(0, 240);
    if (!text) return fail(ack, 'empty_message', 'الرسالة فاضية');
    await withLock(room, async () => {
      noteSilentViolation(room.state, playerId);
      const message: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        playerId,
        nickname: player?.nickname ?? 'مشاهد',
        text,
        at: Date.now(),
      };
      room.chat.push(message);
      if (room.chat.length > 80) room.chat.shift();
      io.to(room.state.code).emit('chat:message', message);
      await afterAction(room);
      ok(ack);
    });
  });

  socket.on('disconnect', async () => {
    const room = await roomOf(socket);
    if (!room) return;
    const playerId = socket.data.playerId;
    if (!playerId) return;
    await withLock(room, async () => {
      const player = room.state.players.find((candidate) => candidate.id === playerId);
      if (player) {
        player.connected = false;
        if (room.sockets.get(playerId) === socket.id) room.sockets.delete(playerId);
      }
      room.spectators = room.spectators.filter((spectator) => spectator.id !== playerId);
      room.spectatorSockets.delete(playerId);
      if (room.hostId === playerId) room.migrateHost();
      if (room.state.players.length > 0 && room.connectedPlayerCount() === 0) {
        clearTimers(room);
        await rooms.save(room);
        return;
      }
      await afterAction(room);
    });
  });
});

server.listen(config.port, () => {
  console.log(`[skru] socket.io + api listening on :${config.port}`);
  console.log(`[skru] allowed web origins: ${config.webOrigins.join(', ')}`);
  console.log(`[skru] livekit: ${livekitConfigured ? 'configured' : 'not configured (text-only fallback)'}`);
});

export { app, server, rooms };
