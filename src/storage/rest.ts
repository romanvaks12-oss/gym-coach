import { db } from "./db";

const REST_KEY = "restPrefs";

/**
 * Отдых между подходами — настройка пользователя по каждому упражнению.
 * Хранится в `meta`, поэтому не требует миграции схемы.
 */
export async function loadRestPrefs(): Promise<Record<string, number>> {
  try {
    const saved = await db.get<Record<string, number>>("meta", REST_KEY);
    if (!saved || typeof saved !== "object") return {};
    const out: Record<string, number> = {};
    for (const [exerciseId, seconds] of Object.entries(saved)) {
      if (Number.isFinite(seconds) && seconds >= 15 && seconds <= 900) out[exerciseId] = seconds;
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveRestPref(exerciseId: string, seconds: number): Promise<void> {
  const prefs = await loadRestPrefs();
  prefs[exerciseId] = seconds;
  await db.putKey("meta", REST_KEY, prefs);
}
