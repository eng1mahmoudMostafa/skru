import type { Card, DealScoreBreakdown, RoundScoreBreakdown } from './types.js';

export function handSum(hand: (Card | null)[]): number {
  return hand.reduce((sum, card) => sum + (card ? card.value : 0), 0);
}

/** Map of playerId -> teamId. Absent means solo play. */
export type Grouping = Record<string, string> | undefined;

function entityOf(playerId: string, groups: Grouping): string {
  return groups?.[playerId] ?? playerId;
}

/** Sums per player, or per team when `groups` is given. */
export function groupSums(sums: Record<string, number>, groups: Grouping): Record<string, number> {
  if (!groups) return { ...sums };
  const out: Record<string, number> = {};
  for (const [playerId, value] of Object.entries(sums)) {
    const entity = entityOf(playerId, groups);
    out[entity] = (out[entity] ?? 0) + value;
  }
  return out;
}

export interface DealScoreOptions {
  /** Player who called Skru, if anyone. A wrong call doubles their hand sum. */
  skruCallerId?: string | null;
  /** Double-round setting: every deal score is multiplied by 2. */
  doubleRound?: boolean;
  /** Silent-round penalties in points, per player. */
  silentPenalties?: Record<string, number>;
  /** Teams, when playing in teams mode. */
  groups?: Grouping;
  /** Players who missed the deal: scored as-is, never auto-zeroed. */
  forfeit?: Record<string, boolean>;
}

export function scoreDeal(handSums: Record<string, number>, options: DealScoreOptions = {}): DealScoreBreakdown {
  const playerIds = Object.keys(handSums);
  const adjusted: Record<string, number> = {};
  for (const playerId of playerIds) {
    let value = handSums[playerId];
    if (options.skruCallerId && playerId === options.skruCallerId) value *= 2;
    if (options.doubleRound) value *= 2;
    value += options.silentPenalties?.[playerId] ?? 0;
    adjusted[playerId] = value;
  }

  const entitySums = groupSums(adjusted, options.groups);

  // A player who missed the deal cannot take the zero: their hand is scored as-is.
  const blockedEntities = new Set<string>();
  if (options.forfeit) {
    const byEntity = new Map<string, { total: number; forfeited: number }>();
    for (const playerId of playerIds) {
      const entity = entityOf(playerId, options.groups);
      const row = byEntity.get(entity) ?? { total: 0, forfeited: 0 };
      row.total += 1;
      if (options.forfeit[playerId]) row.forfeited += 1;
      byEntity.set(entity, row);
    }
    for (const [entity, row] of byEntity) {
      if (row.forfeited === row.total) blockedEntities.add(entity);
    }
  }

  const candidates = Object.entries(entitySums).filter(([entity]) => !blockedEntities.has(entity));
  const pool = candidates.length > 0 ? candidates : Object.entries(entitySums);
  const lowest = Math.min(...pool.map(([, value]) => value));
  const winningEntities = pool.filter(([, value]) => value === lowest).map(([entity]) => entity);

  const dealScores: Record<string, number> = {};
  const winners: string[] = [];
  for (const playerId of playerIds) {
    const entity = entityOf(playerId, options.groups);
    if (winningEntities.includes(entity)) {
      dealScores[playerId] = 0;
      winners.push(playerId);
    } else {
      dealScores[playerId] = adjusted[playerId];
    }
  }

  const skruCallerDoubled = Boolean(
    options.skruCallerId && handSums[options.skruCallerId] !== undefined && !winners.includes(options.skruCallerId),
  );

  return {
    handSums: { ...handSums },
    dealScores,
    entitySums,
    lowest,
    winners,
    skruCallerId: options.skruCallerId ?? null,
    skruCallerDoubled,
  };
}

/**
 * Per round: the entity with the lowest accumulated round score gets 0 added to
 * the game total, everyone else adds their own round score.
 */
export function scoreRound(roundScores: Record<string, number>, groups?: Grouping): RoundScoreBreakdown {
  const playerIds = Object.keys(roundScores);
  const entitySums = groupSums(roundScores, groups);
  const lowest = Math.min(...Object.values(entitySums));
  const winningEntities = Object.entries(entitySums)
    .filter(([, value]) => value === lowest)
    .map(([entity]) => entity);

  const added: Record<string, number> = {};
  const winners: string[] = [];
  for (const playerId of playerIds) {
    const entity = entityOf(playerId, groups);
    if (winningEntities.includes(entity)) {
      added[playerId] = 0;
      winners.push(playerId);
    } else {
      added[playerId] = roundScores[playerId];
    }
  }
  return { roundScores: { ...roundScores }, entitySums, lowest, winners, added };
}

export function isGameOver(totals: Record<string, number>, threshold: number): boolean {
  return Object.values(totals).some((value) => value >= threshold);
}

/** Lowest total wins; the rest are ranked from lowest to highest. */
export function rankPlayers(totals: Record<string, number>): string[] {
  return Object.entries(totals)
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([playerId]) => playerId);
}

export function pickWinner(totals: Record<string, number>): string | null {
  const ranking = rankPlayers(totals);
  return ranking.length > 0 ? ranking[0] : null;
}
