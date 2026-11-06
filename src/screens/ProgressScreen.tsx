import { useEffect, useMemo, useState } from "react";
import type { AppSettings, BodyMetric, MuscleGroup, RunLog, SetLog, Workout } from "../types";
import { MUSCLE_LABELS, byId } from "../domain/catalog";
import { EXERCISES } from "../domain/catalog";
import { db, loadSettings } from "../storage/db";
import { todayIso } from "../core/dates";
import { formatKg } from "../core/validation";
import {
  addDays,
  bodyChange,
  bodySeries,
  dayMonth,
  e1rmSeries,
  epley1rm,
  formatNumber,
  muscleVolume,
  personalBests,
  trendOf,
  weekStart,
  weeklySummaries,
  weekLabel,
  type TrendKind,
  type WeekSummary,
} from "../core/analytics";
import { LineChart, MuscleBars, WeekBars } from "../components/Charts";
import { HistoryView } from "./HistoryScreen";
import { ACTIVITY_ICONS, isActivity } from "../core/weekplan";
import { formatDuration, formatPace, runTotals } from "../core/run";

const TREND_LABEL: Record<TrendKind, string> = {
  progress: "рост",
  plateau: "плато",
  regress: "откат",
  unknown: "мало данных",
};

const signed = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return "0";
  return `${rounded > 0 ? "+" : "−"}${formatKg(Math.abs(rounded))}`;
};

const plural = (count: number, one: string, few: string, many: string): string => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

/** Плавный переход к нужной карточке — по клику на показатель. */
function scrollToCard(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export default function ProgressScreen() {
  const [data, setData] = useState<{
    workouts: Workout[];
    sets: SetLog[];
    body: BodyMetric[];
    runs: RunLog[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      db.getAll<Workout>("workouts"),
      db.getAll<SetLog>("sets"),
      db.getAll<BodyMetric>("body"),
      db.getAll<RunLog>("runs").catch(() => [] as RunLog[]),
    ])
      .then(([workouts, sets, body, runs]) => setData({ workouts, sets, body, runs }))
      .catch(() =>
        setError(
          "Не удалось открыть локальную базу. Закрой другие вкладки приложения и обнови страницу.",
        ),
      );
  }, []);

  if (error) {
    return (
      <div className="screen">
        <h1 className="screen__title">Статистика</h1>
        <p className="notice notice--error">{error}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Обновить страницу
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="screen">
        <h1 className="screen__title">Статистика</h1>
        <p className="card__text">Считаю…</p>
      </div>
    );
  }

  return <ProgressView {...data} todayIso={todayIso()} />;
}

/** Таблица недель: тренировки, подходы, тоннаж — детали к показателям. */
function WeekTable({ weeks }: { weeks: WeekSummary[] }) {
  const current = weeks[weeks.length - 1];
  return (
    <table className="wtable">
      <thead>
        <tr>
          <th scope="col">Неделя</th>
          <th scope="col">Тр.</th>
          <th scope="col">Подх.</th>
          <th scope="col">Тоннаж</th>
        </tr>
      </thead>
      <tbody>
        {[...weeks].reverse().map((week) => (
          <tr key={week.weekStart} className={week === current ? "wtable__row--now" : undefined}>
            <td>{week.label}</td>
            <td>{week.workouts}</td>
            <td>{week.sets}</td>
            <td>{formatNumber(week.tonnage)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ProgressView({
  workouts,
  sets,
  body,
  runs = [],
  todayIso: today,
}: {
  workouts: Workout[];
  sets: SetLog[];
  body: BodyMetric[];
  runs?: RunLog[];
  todayIso: string;
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null);

  // Подтягиваем настройки один раз — цель по весу для линии-ориентира
  useEffect(() => {
    loadSettings().then(s => setSettings(s)).catch(() => {});
  }, []);

  const runStats = useMemo(() => runTotals(runs), [runs]);
  const recentRuns = useMemo(
    () => [...runs].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10),
    [runs],
  );

  /** Дистанция кардио по неделям: группировка по понедельнику, подпись — номер недели */
  const runWeeklyPoints = useMemo(() => {
    const buckets = new Map<string, number>();
    for (const run of runs) {
      if (!Number.isFinite(run.distanceKm) || run.distanceKm <= 0) continue;
      const wk = weekStart(run.date);
      buckets.set(wk, (buckets.get(wk) ?? 0) + run.distanceKm);
    }
    return [...buckets.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-12)
      .map(([start, value]) => ({ label: weekLabel(start), value: Math.round(value * 10) / 10 }));
  }, [runs]);

  /** Есть ли вообще кардио с дистанцией — для решения показывать график или нет */
  const runRunsByWeek = useMemo(() => {
    const map = new Map<string, number>();
    for (const run of runs) {
      if (!Number.isFinite(run.distanceKm) || run.distanceKm <= 0) continue;
      map.set(weekStart(run.date), (map.get(weekStart(run.date)) ?? 0) + run.distanceKm);
    }
    return map;
  }, [runs]);
  const weeks = useMemo(
    () => weeklySummaries({ sets, workouts, todayIso: today, weeks: 8 }),
    [sets, workouts, today],
  );
  const prs = useMemo(
    () => personalBests({ sets, workouts, todayIso: today, days: 7 }),
    [sets, workouts, today],
  );
  const volume = useMemo(
    () => muscleVolume({ sets, workouts, exercises: EXERCISES, sinceIso: addDays(today, -27) }),
    [sets, workouts, today],
  );
  const bodyPoints = useMemo(() => bodySeries(body, today).slice(-12), [body, today]);
  const bodyDiff = useMemo(() => bodyChange(bodyPoints), [bodyPoints]);

  const choices = useMemo(() => {
    const dateById = new Map(workouts.map((w) => [w.id, w.date]));
    const counts = new Map<string, number>();
    for (const set of sets) {
      if (set.isWarmup || !dateById.has(set.workoutId)) continue;
      if (epley1rm(set.weight, set.reps) === null) continue;
      counts.set(set.exerciseId, (counts.get(set.exerciseId) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, count, name: byId(id)?.name ?? id }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [sets, workouts]);

  const [picked, setPicked] = useState<string | null>(null);
  const activeId = picked ?? choices[0]?.id ?? null;
  const [muscleOpen, setMuscleOpen] = useState<string | null>(null);

  const series = useMemo(
    () =>
      activeId
        ? e1rmSeries({ sets, workouts, exerciseId: activeId, todayIso: today, weeks: 8 })
        : [],
    [activeId, sets, workouts, today],
  );
  const trend = trendOf(series.map((point) => point.value));

  const last = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];

  /** Ближайшая неделя с данными до текущей — чтобы дельта была даже после пропуска. */
  const prevWithData =
    [...weeks].reverse().find((week) => week !== last && week.tonnage > 0) ?? null;

  const workouts4 = weeks.slice(-4).reduce((sum, week) => sum + week.workouts, 0);
  const workouts4Prev = weeks.slice(-8, -4).reduce((sum, week) => sum + week.workouts, 0);
  const tonnageBase = prev && prev.tonnage > 0 ? prev : prevWithData;
  const setsBase = prev && prev.sets > 0 ? prev : prevWithData;
  const tonnageDelta =
    tonnageBase && tonnageBase.tonnage > 0
      ? Math.round(((last.tonnage - tonnageBase.tonnage) / tonnageBase.tonnage) * 100)
      : null;
  const setsDelta =
    setsBase && setsBase.sets > 0 ? Math.round(((last.sets - setsBase.sets) / setsBase.sets) * 100) : null;
  const workouts4Delta =
    workouts4Prev > 0 ? Math.round(((workouts4 - workouts4Prev) / workouts4Prev) * 100) : null;
  const bodyLast = bodyPoints.length > 0 ? bodyPoints[bodyPoints.length - 1].weightKg : null;
  const bodyDeltaPct =
    bodyDiff && bodyDiff.from > 0
      ? Math.round((bodyDiff.deltaKg / bodyDiff.from) * 100 * 10) / 10
      : null;

  const lastWorkout = useMemo(() => {
    const done = [...workouts].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!done) return null;
    const count = sets.filter((set) => set.workoutId === done.id && !set.isWarmup).length;
    return { date: done.date, sets: count };
  }, [workouts, sets]);

  /** Разбивка объёма группы по упражнениям — по клику на полосу. */
  const muscleBreakdown = useMemo(() => {
    const dateById = new Map(workouts.map((workout) => [workout.id, workout.date]));
    const since = addDays(today, -27);
    const map = new Map<MuscleGroup, Map<string, number>>();
    for (const set of sets) {
      if (set.isWarmup) continue;
      const date = dateById.get(set.workoutId);
      if (!date || date < since) continue;
      const exercise = byId(set.exerciseId);
      if (!exercise) continue;
      const perExercise = map.get(exercise.primaryMuscle) ?? new Map<string, number>();
      perExercise.set(exercise.id, (perExercise.get(exercise.id) ?? 0) + 1);
      map.set(exercise.primaryMuscle, perExercise);
    }
    return map;
  }, [sets, workouts, today]);

  const bodyRows = useMemo(
    () =>
      bodyPoints
        .map((point, index) => ({
          point,
          delta:
            index > 0 ? Math.round((point.weightKg - bodyPoints[index - 1].weightKg) * 10) / 10 : null,
        }))
        .reverse()
        .slice(0, 6),
    [bodyPoints],
  );

  if (workouts.length === 0) {
    return (
      <div className="screen">
        <h1 className="screen__title">Статистика</h1>
        <section className="card">
          <h2 className="card__title">Пока пусто</h2>
          <p className="card__text">
            Заверши первую тренировку — здесь появятся тоннаж по неделям, оценка силы, объём по
            группам мышц и вес тела.
          </p>
        </section>
        <section className="card card--muted">
          <h2 className="card__title">Как это читать</h2>
          <ul className="list">
            <li>тоннаж — сумма «вес × повторы» по рабочим подходам;</li>
            <li>1ПМ — оценка по формуле Эпли, ориентир, а не проверенный максимум;</li>
            <li>тренд — сравнение двух последних недель с двумя предыдущими;</li>
            <li>всё считается на телефоне, данные никуда не уходят.</li>
          </ul>
        </section>
      </div>
    );
  }

  const activeName = activeId ? (byId(activeId)?.name ?? activeId) : null;
  const activeInChoices = choices.some((choice) => choice.id === activeId);
  const breakdown = muscleOpen ? [...(muscleBreakdown.get(muscleOpen as MuscleGroup) ?? new Map())] : [];
  const muscleLabel = muscleOpen ? (MUSCLE_LABELS[muscleOpen as MuscleGroup] ?? muscleOpen) : "";

  return (
    <div className="progress-scope">
      <div className="progress">
      <div className="progress__head">
        <h1 className="screen__title">Статистика</h1>
        {lastWorkout && (
          <p className="hint">
            Последняя тренировка: {dayMonth(lastWorkout.date)} · {lastWorkout.sets}{" "}
            {plural(lastWorkout.sets, "подход", "подхода", "подходов")} · нажми на показатель, чтобы
            увидеть детали
          </p>
        )}
      </div>

      <div className="progress__main">
        <div className="stats">
          <button
            type="button"
            className="stat stat--button"
            onClick={() => scrollToCard("weeks-card")}
          >
            <span className="stat__value">{formatNumber(last.tonnage)}</span>
            <span className="stat__label">кг тоннажа за неделю</span>
            {tonnageDelta !== null && (
              <span
                className={
                  tonnageDelta >= 0 ? "stat__delta stat__delta--up" : "stat__delta stat__delta--down"
                }
              >
                {tonnageDelta >= 0 ? "+" : "−"}
                {Math.abs(tonnageDelta)} %{" "}
                {tonnageBase === prev ? "к прошлой" : `к неделе ${tonnageBase?.label}`}
              </span>
            )}
            {tonnageDelta === null && <span className="stat__delta">первая неделя с данными</span>}
          </button>

          <button
            type="button"
            className="stat stat--button"
            onClick={() => scrollToCard("weeks-card")}
          >
            <span className="stat__value">{workouts4}</span>
            <span className="stat__label">
              {plural(workouts4, "тренировка", "тренировки", "тренировок")} за 4 недели
            </span>
            {workouts4Delta !== null && (
              <span
                className={
                  workouts4Delta >= 0 ? "stat__delta stat__delta--up" : "stat__delta stat__delta--down"
                }
              >
                {workouts4Delta >= 0 ? "+" : "−"}
                {Math.abs(workouts4Delta)} % к пред. 4 нед.
              </span>
            )}
            {workouts4Delta === null && <span className="stat__delta">первый период</span>}
          </button>

          <button
            type="button"
            className="stat stat--button"
            onClick={() => scrollToCard("muscles-card")}
          >
            <span className="stat__value">{last.sets}</span>
            <span className="stat__label">
              {plural(last.sets, "подход", "подхода", "подходов")} за неделю
            </span>
            {setsDelta !== null && (
              <span
                className={
                  setsDelta >= 0 ? "stat__delta stat__delta--up" : "stat__delta stat__delta--down"
                }
              >
                {setsDelta >= 0 ? "+" : "−"}
                {Math.abs(setsDelta)} % {setsBase === prev ? "к прошлой" : `к неделе ${setsBase?.label}`}
              </span>
            )}
            {setsDelta === null && <span className="stat__delta">первая неделя с данными</span>}
          </button>

          <button
            type="button"
            className="stat stat--button"
            onClick={() => scrollToCard("body-card")}
          >
            <span className="stat__value">{bodyLast === null ? "—" : formatKg(bodyLast)}</span>
            <span className="stat__label">кг вес тела</span>
            {bodyDiff && (
              <span
                className={
                  bodyDiff.deltaKg >= 0 ? "stat__delta stat__delta--up" : "stat__delta stat__delta--down"
                }
              >
                {signed(bodyDiff.deltaKg)} кг
                {bodyDeltaPct !== null ? ` (${bodyDeltaPct >= 0 ? "+" : ""}${bodyDeltaPct}%)` : ""}
              </span>
            )}
          </button>
        </div>

        <section className="card" id="tonnage-card">
          <h2 className="card__title">Тоннаж по неделям</h2>
          <WeekBars weeks={weeks} format={formatNumber} />
          <p className="hint">
            Сумма «вес × повторы» по рабочим подходам. Неделя {last.label}:{" "}
            {formatNumber(last.tonnage)} кг.
          </p>
        </section>

        <section className="card" id="body-card">
          <h2 className="card__title">Вес тела</h2>
          {bodyPoints.length >= 2 ? (
            <LineChart
              points={bodyPoints.map((point) => ({ label: point.label, value: point.weightKg }))}
              format={formatKg}
              unit="кг"
              ariaLabel="Вес тела по замерам"
              goal={settings?.targetWeightKg ?? null}
              goalLabel={settings?.targetWeightKg ? `цель ${settings.targetWeightKg} кг` : undefined}
            />
          ) : (
            <p className="hint">Нужно два замера: вес тела вводится в брифе перед тренировкой.</p>
          )}
          {bodyDiff && (
            <p className="card__text">
              {formatKg(bodyDiff.from)} → {formatKg(bodyDiff.to)} кг, {signed(bodyDiff.deltaKg)} кг за{" "}
              {formatKg(bodyDiff.weeks)} нед.
              {bodyDiff.perWeekKg !== null && ` (${signed(bodyDiff.perWeekKg)} кг в неделю)`}
            </p>
          )}
          {bodyRows.length > 0 && (
            <ul className="datalist">
              {bodyRows.map(({ point, delta }) => (
                <li key={`${point.date}-${point.weightKg}`} className="datalist__row">
                  <span>{dayMonth(point.date)}</span>
                  <span className="datalist__value">
                    {formatKg(point.weightKg)} кг
                    {delta !== null && delta !== 0 && (
                      <span className={delta > 0 ? "datalist__delta" : "datalist__delta datalist__delta--down"}>
                        {" "}
                        {signed(delta)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" id="run-card">
          <h2 className="card__title">Кардио</h2>
          {runStats.count === 0 ? (
            <p className="hint">
              Пока нет кардио. Отметь бег, плавание или велосипед в брифе — попадёт сюда.
            </p>
          ) : (
            <>
              {/* Сводка по всем видам кардио */}
              <div className="stats">
                <div className="stat">
                  <span className="stat__value">{formatNumber(runStats.totalKm)}</span>
                  <span className="stat__label">км всего</span>
                </div>
                {runStats.paceSecPerKm !== null && (
                  <div className="stat">
                    <span className="stat__value">{formatPace(runStats.paceSecPerKm)}</span>
                    <span className="stat__label">средний темп</span>
                  </div>
                )}
                <div className="stat">
                  <span className="stat__value">{runStats.count}</span>
                  <span className="stat__label">сеансов</span>
                </div>
              </div>

              {/* График дистанции по неделям */}
              {weeks.length > 0 && runRunsByWeek.size > 0 && (
                <LineChart
                  points={runWeeklyPoints.map((p) => ({ label: p.label, value: p.value }))}
                  format={(v) => v.toFixed(1)}
                  unit="км"
                  ariaLabel="Кардио по неделям"
                />
              )}

              {/* Последние сеансы */}
              <ul className="datalist">
                {recentRuns.map((run) => (
                  <li key={run.id} className="datalist__row">
                    <span>{weekLabel(run.date)}</span>
                    <span className="datalist__value">
                      {run.activity && isActivity(run.activity) ? `${ACTIVITY_ICONS[run.activity]} ` : ""}
                      {formatNumber(run.distanceKm)} км
                      {run.durationSec > 0 ? ` · ${formatDuration(run.durationSec)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <div className="progress__side">
        <section className="card" id="strength-card">
          <h2 className="card__title">Сила: оценка 1ПМ</h2>
          <p className="hint">
            Эпли: вес × (1 + повторы / 30). Ориентир для сравнения недель, а не проверенный максимум.
          </p>

          {choices.length > 0 ? (
            <>
              <div className="chips chips--wrap">
                {choices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    className={
                      choice.id === activeId ? "chip chip--sm chip--active" : "chip chip--sm"
                    }
                    onClick={() => setPicked(choice.id)}
                  >
                    {choice.name}
                  </button>
                ))}
                {activeId && !activeInChoices && (
                  <button
                    type="button"
                    className="chip chip--sm chip--active"
                    onClick={() => setPicked(null)}
                    title="Вернуться к частым упражнениям"
                  >
                    {activeName} ✕
                  </button>
                )}
              </div>

              <LineChart
                points={series.map((point) => ({ label: point.label, value: point.value }))}
                format={formatKg}
                unit="кг"
                ariaLabel={`Оценка 1ПМ: ${activeName ?? "упражнение"}`}
              />

              {series.length > 0 && (
                <div className="trendrow">
                  <span className={`badge badge--${trend.kind}`}>{TREND_LABEL[trend.kind]}</span>
                  <span className="hint">
                    {trend.changePct === null
                      ? "для тренда нужно 4 недели данных"
                      : `${trend.changePct > 0 ? "+" : ""}${formatKg(trend.changePct)} % за 4 недели`}{" "}
                    · лучший ≈ {formatKg(Math.max(...series.map((point) => point.value)))} кг
                  </span>
                </div>
              )}
            </>
          ) : (
            <p className="hint">Оценка силы появится, когда запишешь подходы с весом и повторами до 15.</p>
          )}
        </section>

        <section className="card" id="muscles-card">
          <h2 className="card__title">Объём по группам · 4 недели</h2>
          <MuscleBars
            rows={volume.slice(0, 8).map((item) => ({
              key: item.muscle,
              label: MUSCLE_LABELS[item.muscle] ?? item.muscle,
              value: item.sets,
            }))}
            onSelect={(key) => setMuscleOpen((current) => (current === key ? null : key))}
            activeKey={muscleOpen}
          />
          <p className="hint">
            Основная группа — 1 подход, синергист — 0,5. Ориентир: 10–20 подходов на группу в неделю.
            {muscleOpen ? " Нажми на группу ещё раз, чтобы свернуть." : " Нажми на группу — покажу упражнения."}
          </p>

          {muscleOpen && (
            <div className="breakdown">
              <h3 className="card__title">{muscleLabel}: из чего сложилось</h3>
              {breakdown.length === 0 ? (
                <p className="hint">За 4 недели не было рабочих подходов на эту группу.</p>
              ) : (
                <ul className="datalist">
                  {[...breakdown]
                    .sort((a, b) => b[1] - a[1])
                    .map(([exerciseId, count]) => (
                      <li key={exerciseId} className="datalist__row">
                        <span>{byId(exerciseId)?.name ?? exerciseId}</span>
                        <span className="datalist__value">
                          {count} {plural(count, "подход", "подхода", "подходов")}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="card progress__weeks" id="weeks-card">
          <h2 className="card__title">Недели</h2>
          <WeekTable weeks={weeks} />
          <p className="hint">Текущая неделя выделена. Тоннаж — в килограммах.</p>
        </section>

        <section className="card" id="prs-card">
          <h2 className="card__title">Личные рекорды</h2>
          {prs.length === 0 ? (
            <p className="hint">Рекорды появятся, когда будут подходы с весом.</p>
          ) : (
            <ul className="prlist">
              {prs.slice(0, 6).map((pr) => {
                const exercise = byId(pr.exerciseId);
                if (!exercise) return null;
                return (
                  <li key={pr.exerciseId}>
                    <button
                      type="button"
                      className="prlist__row prlist__row--button"
                      onClick={() => {
                        setPicked(pr.exerciseId);
                        scrollToCard("strength-card");
                      }}
                      title="Показать график силы"
                    >
                      <span className="prlist__name">
                        {exercise.name}
                        {pr.recent && <span className="badge badge--progress">новый</span>}
                      </span>
                      <span className="prlist__value">≈ {formatKg(pr.e1rm)} кг</span>
                      <span className="prlist__meta">
                        {dayMonth(pr.date)} · {formatKg(pr.weight)} × {pr.reps}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="hint">Нажми на рекорд — покажу график силы этого упражнения.</p>
        </section>
      </div>

      <p className="hint progress__footer">
        Все цифры считаются на этом устройстве по локальным данным.
      </p>

      <section className="card" id="history-card">
        <h2 className="card__title">Недавние тренировки</h2>
        <HistoryView workouts={workouts} sets={sets} />
      </section>
      </div>
    </div>
  );
}
