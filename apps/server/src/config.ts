import 'dotenv/config';

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: num(process.env.PORT, 4000),
  webOrigins: (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((item) => item.trim()),
  redisUrl: process.env.REDIS_URL ?? '',
  roomTtlSec: num(process.env.ROOM_TTL_SEC, 6 * 60 * 60),
  /** How long the deal summary stays up before the next deal starts. */
  dealSummaryMs: num(process.env.DEAL_SUMMARY_MS, 9000),
  /** How long the round summary waits before the next round starts. */
  roundSummaryMs: num(process.env.ROUND_SUMMARY_MS, 25000),
  /** Auto-play delay when the player on turn has dropped. */
  disconnectGraceMs: num(process.env.DISCONNECT_GRACE_MS, 5000),
  livekit: {
    url: process.env.LIVEKIT_URL ?? '',
    apiKey: process.env.LIVEKIT_API_KEY ?? '',
    apiSecret: process.env.LIVEKIT_API_SECRET ?? '',
  },
};

export const livekitConfigured = Boolean(config.livekit.url && config.livekit.apiKey && config.livekit.apiSecret);
