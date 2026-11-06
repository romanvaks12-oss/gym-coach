/**
 * Серия недель: сколько недель подряд была хотя бы одна тренировка.
 *
 * Неделя начинается в понедельник и считается по локальной дате. Дни отдыха серию
 * не ломают — ломает только полностью пропущенная неделя.
 */

const MS_WEEK = 7 * 86_400_000;

/** Понедельник той недели, в которую попадает дата (локально, без времени) */
export function mondayOf(dateIso: string): number | null {
  const date = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const weekday = (date.getDay() + 6) % 7; // понедельник = 0
  date.setDate(date.getDate() - weekday);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export interface StreakInfo {
  /** Недели подряд, включая текущую или прошлую */
  current: number;
  /** Самая длинная серия за всю историю */
  best: number;
}

export function streakWeeks(dates: string[], todayIso: string): StreakInfo {
  const weeks = new Set<number>();
  for (const date of dates) {
    const monday = mondayOf(date);
    if (monday !== null) weeks.add(monday);
  }
  if (weeks.size === 0) return { current: 0, best: 0 };

  const sorted = [...weeks].sort((a, b) => a - b);

  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    run = sorted[i] - sorted[i - 1] === MS_WEEK ? run + 1 : 1;
    if (run > best) best = run;
  }

  const todayMonday = mondayOf(todayIso);
  if (todayMonday === null) return { current: 0, best };

  // Текущая неделя ещё идёт: если на ней пока не тренировались, серию не рвём
  let cursor = weeks.has(todayMonday) ? todayMonday : todayMonday - MS_WEEK;
  let current = 0;
  while (weeks.has(cursor)) {
    current += 1;
    cursor -= MS_WEEK;
  }

  return { current, best };
}
