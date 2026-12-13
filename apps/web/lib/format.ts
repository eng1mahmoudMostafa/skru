const arabicNumbers = new Intl.NumberFormat('ar-EG', { useGrouping: false });

/** Scores and counters in Arabic-Indic digits, matching the RTL interface. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '٠';
  return arabicNumbers.format(value);
}

export function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return formatNumber(safe);
}

export function teamLabel(team: string | null): string {
  if (!team) return '';
  const map: Record<string, string> = { A: 'أ', B: 'ب', C: 'ج' };
  return `فريق ${map[team] ?? team}`;
}
