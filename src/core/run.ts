/**
 * Бег: темп, длительность и итоги. Чистые функции — без DOM и сети.
 * Темп — секунды на километр; храним время и дистанцию, темп считаем из них.
 */

export interface RunEntry {
  distanceKm: number;
  durationSec: number;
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
  const valid = runs.filter(
    (run) =>
      Number.isFinite(run.distanceKm) &&
      run.distanceKm > 0 &&
      Number.isFinite(run.durationSec) &&
      run.durationSec >= 0,
  );
  const totalKm = Math.round(valid.reduce((sum, run) => sum + run.distanceKm, 0) * 10) / 10;
  const totalSec = valid.reduce((sum, run) => sum + run.durationSec, 0);
  return {
    totalKm,
    totalSec,
    paceSecPerKm: paceSecPerKm(totalKm, totalSec),
    count: valid.length,
  };
}
