/**
 * Кардио: темп, длительность, итоги и разбивка по видам.
 * Чистые функции — без DOM и сети. Темп — секунды на километр;
 * храним время и дистанцию, темп считаем из них.
 */
import type { ActivityType } from "../types";

export interface RunEntry {
  distanceKm: number;
  durationSec: number;
}

/** Длина дорожки нашего бассейна: 40 м, а не олимпийские 50 */
export const SWIM_LAP_METERS = 40;

/** Дорожки бассейна → километры. Мусор и ноль → 0 */
export function swimDistanceKm(laps: number | string, lapMeters = SWIM_LAP_METERS): number {
  const n = typeof laps === "string" ? Number(laps.replace(",", ".")) : laps;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * lapMeters) / 1000;
}

export function paceSecPerKm(distanceKm: number, durationSec: number): number | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(durationSec)) return null;
  if (distanceKm <= 0 || durationSec <= 0) return null;
  return Math.round(durationSec / distanceKm);
}

/** «5:32 /км» */
export function formatPace(secPerKm: number | null): string {
  if (secPerKm === null || !Number.isFinite(secPerKm) || secPerKm <= 0) return "—";
  const safe = Math.round(secPerKm);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")} /км`;
}

/** «32:15» или «1:05:40» */
export function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${minutes}:${ss}`;
}

/** «32:15», «32,5» или «32» (минуты) → секунды. Пустое или мусор → null */
export function parseDuration(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  if (!cleaned) return null;
  if (cleaned.includes(":")) {
    const [minutesPart, secondsPart] = cleaned.split(":");
    const minutes = Number(minutesPart);
    const seconds = Number(secondsPart ?? "0");
    if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
    if (minutes < 0 || seconds < 0 || seconds >= 60) return null;
    const total = Math.round(minutes * 60 + seconds);
    return total > 0 ? total : null;
  }
  const minutes = Number(cleaned);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return Math.round(minutes * 60);
}

export interface RunTotals {
  totalKm: number;
  totalSec: number;
  paceSecPerKm: number | null;
  count: number;
}

export function runTotals(runs: RunEntry[]): RunTotals {
  const valid = runs.filter(isMeasurable);
  const totalKm = valid.reduce((sum, run) => sum + run.distanceKm, 0);
  const totalSec = valid.reduce((sum, run) => sum + run.durationSec, 0);
  return {
    totalKm: Math.round(totalKm * 100) / 100,
    totalSec,
    paceSecPerKm: paceSecPerKm(totalKm, totalSec),
    count: valid.length,
  };
}

/* ------------------------------------------------------------------ */
/* Разбивка по видам: бег, плавание, велосипед                         */
/* ------------------------------------------------------------------ */

export type CardioKind = ActivityType;

export const CARDIO_KINDS: CardioKind[] = ["run", "swim", "bike"];

/** Запись годна для статистики: дистанция есть, время не отрицательное */
function isMeasurable(run: RunEntry): boolean {
  return (
    Number.isFinite(run.distanceKm) &&
    run.distanceKm > 0 &&
    Number.isFinite(run.durationSec) &&
    run.durationSec >= 0
  );
}

/** Старые записи без поля активности — это бег */
export function kindOf(run: { activity?: string | null }): CardioKind {
  return run.activity === "swim" || run.activity === "bike" || run.activity === "run"
    ? (run.activity as CardioKind)
    : "run";
}

export interface CardioTotals extends RunTotals {
  kind: CardioKind;
  /** Плавание удобно мерить дорожками и метрами, а не километрами */
  meters: number;
  laps: number;
}

export function cardioTotals(
  kind: CardioKind,
  runs: (RunEntry & { activity?: CardioKind | null })[],
): CardioTotals {
  const mine = runs.filter((run) => kindOf(run) === kind && isMeasurable(run));
  const totals = runTotals(mine);
  const meters = Math.round(totals.totalKm * 1000);
  return {
    ...totals,
    totalKm: Math.round(totals.totalKm * 100) / 100,
    kind,
    meters,
    laps: Math.round(meters / SWIM_LAP_METERS),
  };
}

export interface CardioWeekPoint {
  week: string;
  /** Км для бега/вела, метры для плавания */
  value: number;
  sessions: number;
}

/** Динамика одного вида по ISO-неделям, от старых к новым. */
export function cardioWeekly(
  kind: CardioKind,
  runs: (RunEntry & { activity?: CardioKind | null; date?: string })[],
  weekOf: (date: string) => string,
): CardioWeekPoint[] {
  const buckets = new Map<string, { value: number; sessions: number }>();
  for (const run of runs) {
    if (kindOf(run) !== kind || !isMeasurable(run) || !run.date) continue;
    const week = weekOf(run.date);
    const meters = Math.round(run.distanceKm * 1000);
    const current = buckets.get(week) ?? { value: 0, sessions: 0 };
    // Плавание показываем в метрах — 440 м читаются лучше, чем 0.44 км
    buckets.set(week, {
      value: current.value + (kind === "swim" ? meters : run.distanceKm),
      sessions: current.sessions + 1,
    });
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([week, entry]) => ({
      week,
      value: kind === "swim" ? entry.value : Math.round(entry.value * 100) / 100,
      sessions: entry.sessions,
    }));
}

