import { weekStart, weekLabel } from "../core/analytics";
import { useEffect, useState } from "react";
import type { ActiveSession, BodyMetric, Brief, MuscleGroup, RunLog, SetLog, Workout } from "../types";
import { EXERCISES } from "../domain/catalog";
import {
  buildFocusedPlan,
  buildPlans,
  DAY_TYPE_LABELS,
  type DayType,
  type PlanOption,
} from "../core/plan";
import { computeReadiness, type ReadinessResult } from "../core/readiness";
import { nowIso, todayIso } from "../core/dates";
import { clearActiveSession, db, loadActiveSession, loadSettings, saveActiveSession } from "../storage/db";
import { isConfigured, syncNow } from "../storage/sync";
import { loadHistory, loadLastDay, saveLastDay } from "../storage/history";
import { loadWeekPlan, saveWeekPlan } from "../storage/weekplan";
import {
  DEFAULT_WEEK_PLAN,
  WEEKDAY_SHORT,
  isActivity,
  isoWeekday,
  plannedDayFor,
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  type WeekPlan,
} from "../core/weekplan";
import MuscleMap from "../components/MuscleMap";
import DayPicker from "../components/DayPicker";
import WeighInSheet from "../components/WeighInSheet";
import CardioSheet, { type CardioDraft } from "../components/CardioSheet";
import { LineChart } from "../components/Charts";
import { streakWeeks } from "../core/streak";
import BriefForm from "./BriefForm";
import PlanPicker from "./PlanPicker";
import WorkoutRunner from "./WorkoutRunner";

type SyncNote =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "off" }
  | { kind: "ok"; total: number }
  | { kind: "error"; message: string };

type Step =
  | { kind: "brief" }
  | { kind: "plans"; plans: PlanOption[]; readiness: ReadinessResult; brief: Brief }
  | { kind: "workout"; plan: PlanOption; workoutId: string; startedAt: number; readiness: number; index: number; logs: SetLog[] }
  | {
      kind: "done";
      tonnage: number;
      sets: number;
      minutes: number;
      exerciseCount: number;
      /** Какие мышцы качали — для карты на итоговом экране */
      muscles: { primary: MuscleGroup; secondary: MuscleGroup[] } | null;
    };

/** Какие мышцы подсветить на мини-силуэте для типа дня */
const DAY_MUSCLES: Record<DayType, { primary: MuscleGroup; secondary: MuscleGroup[] }> = {
  chest: { primary: "chest", secondary: ["triceps", "biceps"] },
  back: { primary: "back", secondary: ["lats", "shoulders"] },
  legs: { primary: "quads", secondary: ["glutes", "hamstrings"] },
  custom: { primary: "shoulders", secondary: ["biceps"] },
};

/** Подпись типа дня в истории: по идентификатору плана */
function planLabel(planId?: string): string {
  if (planId?.includes("custom")) return "Свой набор";
  if (planId?.includes("chest")) return "Грудь и руки";
  if (planId?.includes("back")) return "Спина и плечи";
  if (planId?.includes("legs")) return "Ноги";
  return "Тренировка";
}

function shortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/** «1 неделя», «2 недели», «5 недель» */
function weekWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "неделя";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "недели";
  return "недель";
}

function ActivityMonth({ today, dates }: { today: string; dates: Set<string> }) {
  const [offset, setOffset] = useState(0);
  const first = new Date(today + "T12:00:00");
  first.setDate(1);
  first.setMonth(first.getMonth() + offset);
  const month = todayIso(first).slice(0, 7);
  const weeks: string[] = [];
  for (let monday = weekStart(month + "-01"); monday.slice(0, 7) <= month; monday = addDaysIso(monday, 7)) {
    weeks.push(monday);
  }
  return <div className="activity-month">
    <div className="activity-month__nav">
      <button className="mini" aria-label="Предыдущий месяц" onClick={() => setOffset(offset - 1)}>‹</button>
      <strong aria-live="polite">{first.toLocaleDateString("ru-RU", { month: "long", year: "numeric" })}</strong>
      <button className="mini" aria-label="Следующий месяц" disabled={offset === 0} onClick={() => setOffset(offset + 1)}>›</button>
    </div>
    <table aria-label="Дни тренировок"><thead><tr><th>Нед.</th>{WEEKDAY_SHORT.map(d => <th key={d}>{d}</th>)}</tr></thead>
      <tbody>{weeks.map(monday => <tr key={monday}><th scope="row">{weekLabel(monday)}</th>
        {WEEKDAY_SHORT.map((_, i) => {
          const day = addDaysIso(monday, i);
          if (!day.startsWith(month)) return <td key={day} />;
          const active = dates.has(day);
          return <td key={day}><span className={active ? "trained" : ""} aria-current={day === today ? "date" : undefined}
            aria-label={day + (active ? ": тренировка" : ": без записи")}>{Number(day.slice(-2))}</span></td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function addDaysIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateIso;
  date.setDate(date.getDate() + days);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export default function TodayScreen({ startRequest = 0 }: { startRequest?: number }) {
  const [step, setStep] = useState<Step>({ kind: "brief" });
  const [busy, setBusy] = useState(false);
  const [sync, setSync] = useState<SyncNote>({ kind: "idle" });
  const [active, setActive] = useState<ActiveSession | null>(null);
  const [week, setWeek] = useState<WeekPlan>(DEFAULT_WEEK_PLAN);
  const [briefOpen, setBriefOpen] = useState(false);
  const [weighOpen, setWeighOpen] = useState(false);
  /** Кардио отдельно от тренировки: бег/плавание/велосипед в любой день */
  const [cardioOpen, setCardioOpen] = useState<CardioDraft["activity"] | null>(null);
  const [lastCardio, setLastCardio] = useState("");
  /** Честная ошибка вместо вечного «Считаю план…» */
  const [planError, setPlanError] = useState<string | null>(null);
  /** День, для которого открыт выбор тренировки */
  const [dayPick, setDayPick] = useState<number | null>(null);
  /** Даты, когда тренировка уже была — для точек в полосе недели */
  const [doneDates, setDoneDates] = useState<Set<string>>(new Set());
  /** Последняя тренировка и последний вес — карточки-сводка на главной */
  const [lastWorkout, setLastWorkout] = useState<Workout | null>(null);
  const [lastWeight, setLastWeight] = useState<BodyMetric | null>(null);
  /** Точки графика веса — последние 30 замеров */
  const [bodyPoints, setBodyPoints] = useState<{ label: string; value: number }[]>([]);

  useEffect(() => {
    loadActiveSession().then(setActive).catch(() => setActive(null));
    loadWeekPlan().then(setWeek).catch(() => setWeek(DEFAULT_WEEK_PLAN));
    db.getAll<Workout>("workouts")
      .then((all) => {
        setDoneDates(prev => new Set([...prev, ...all.map(w => w.date)]));
        const latest = [...all].sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;
        setLastWorkout(latest);
      })
      .catch(() => {});
    // Кардио тоже помечает день сделанным и входит в серию недель
    db.getAll<RunLog>("runs")
      .then((all) => setDoneDates((prev) => new Set([...prev, ...all.map((r) => r.date)])))
      .catch(() => {});
    db.getAll<BodyMetric>("body")
      .then((all) => {
        const sorted = [...all].sort((a, b) => (a.date < b.date ? -1 : 1));
        setLastWeight(sorted[sorted.length - 1] ?? null);
        setBodyPoints(
          sorted.slice(-30).map((metric) => ({
            label: shortDate(metric.date),
            value: metric.weightKg,
          })),
        );
      })
      .catch(() => {
        setLastWeight(null);
        setBodyPoints([]);
      });
  }, []);

  function updateWeek(next: WeekPlan) {
    setWeek(next);
    void saveWeekPlan(next);
  }

  /** Кнопка «Начать» по центру нижнего меню: открыть бриф (или продолжить сессию) */
  useEffect(() => {
    if (startRequest > 0) setBriefOpen(true);
  }, [startRequest]);

  /** Быстрое взвешивание: точка на сегодня, сразу в локальную базу и в очередь синка */
  async function saveWeighIn(kg: number) {
    const timestamp = nowIso();
    const metric: BodyMetric = {
      id: `${todayIso()}-weight`,
      date: todayIso(),
      weightKg: kg,
      createdAt: timestamp,
      pendingSync: true,
    };
    await db.put("body", metric);
    setLastWeight(metric);
    setWeighOpen(false);
    void trySync();
  }

  /** Тихий синк после тренировки: никогда не блокирует сводку и не мешает сохранить данные. */
  async function trySync() {
    setSync({ kind: "sending" });
    try {
      const settings = await loadSettings();
      if (!isConfigured(settings)) {
        setSync({ kind: "off" });
        return;
      }
      const result = await syncNow(settings);
      if (result.ok) setSync({ kind: "ok", total: result.pushed + result.pulled });
      else setSync({ kind: "error", message: result.error ?? "не получилось" });
    } catch {
      setSync({ kind: "error", message: "сеть недоступна" });
    }
  }

  async function onBrief(brief: Brief) {
    setBusy(true);
    setPlanError(null);
    try {
      const today = todayIso();
      const readiness = computeReadiness(brief);
      const [history, lastDay] = await Promise.all([loadHistory(), loadLastDay(today)]);
      const planned = plannedDayFor(week, today);
      // Выбрал мышцы сам — собираем ровно под них; иначе движок решает по восстановлению
      const plans =
        brief.focus && brief.focus.length > 0
          ? buildFocusedPlan({
              focus: brief.focus,
              brief,
              readiness,
              history,
              exercises: EXERCISES,
              todayIso: today,
            })
          : buildPlans({
              brief,
              readiness,
              history,
              exercises: EXERCISES,
              todayIso: today,
              lastDayType: lastDay?.dayType ?? null,
              preferredDayType: isActivity(planned) ? null : planned === "rest" ? null : planned,
            });

      // Кардио за сегодня — отдельная запись (включая плавание без времени).
      if (brief.cardio) {
        await saveCardio(brief.cardio);
      }

      setStep({ kind: "plans", plans, readiness, brief });
    } catch {
      setPlanError("Не удалось собрать план. Обнови страницу и попробуй ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Сохраняет кардио (бег / плавание / велосипед) как запись на сегодня.
   * Работает и вне тренировки: в день отдыха можно просто записать активность.
   */
  async function saveCardio(draft: CardioDraft) {
    try {
      const run: RunLog = {
        id: crypto.randomUUID(),
        date: todayIso(),
        activity: draft.activity,
        distanceKm: draft.distanceKm,
        durationSec: draft.durationSec,
        createdAt: nowIso(),
        pendingSync: true,
      };
      await db.put("runs", run);
      const date = run.date;
      setDoneDates((prev) => new Set(prev).add(date));
      void trySync();
      return true;
    } catch {
      setPlanError("Кардио сохранить не удалось — обнови страницу и попробуй снова.");
      return false;
    }
  }

  function onPick(plan: PlanOption, readiness: number) {
    const session: ActiveSession = {
      workoutId: crypto.randomUUID(),
      planId: plan.id,
      plan,
      startedAt: Date.now(),
      date: todayIso(),
      readiness,
      index: 0,
      logs: [],
    };
    void saveActiveSession(session);
    setActive(session);
    setStep({
      kind: "workout",
      plan,
      workoutId: session.workoutId,
      startedAt: session.startedAt,
      readiness,
      index: 0,
      logs: [],
    });
  }

  function resumeActive() {
    if (!active) return;
    setStep({
      kind: "workout",
      plan: active.plan,
      workoutId: active.workoutId,
      startedAt: active.startedAt,
      readiness: active.readiness,
      index: active.index,
      logs: active.logs,
    });
  }

  async function cancelActive() {
    await clearActiveSession();
    setActive(null);
    setStep({ kind: "brief" });
  }

  async function onFinish(
    logs: SetLog[],
    durationMin: number,
    plan: PlanOption,
    workoutId: string,
    readiness: number,
  ) {
    const timestamp = nowIso();
    const workout: Workout = {
      id: workoutId,
      date: todayIso(),
      readiness,
      durationMin,
      planId: plan.id,
      createdAt: timestamp,
      updatedAt: timestamp,
      pendingSync: true,
    };

    await db.put("workouts", workout);
    setDoneDates((prev) => new Set(prev).add(workout.date));
    for (const log of logs) {
      await db.put("sets", log);
    }
    if (plan.bodyWeightKg) {
      await db.put("body", {
        id: `${workout.date}-weight`,
        date: workout.date,
        weightKg: plan.bodyWeightKg,
        createdAt: timestamp,
        pendingSync: true,
      });
    }
    await saveLastDay(plan.dayType, workout.date);
    await clearActiveSession();
    setActive(null);

    const tonnage = logs.reduce((sum, l) => sum + l.weight * l.reps, 0);

    // Куда ушёл объём: считаем рабочие подходы по основной мышце упражнения
    const perMuscle = new Map<MuscleGroup, number>();
    for (const log of logs) {
      const exercise = EXERCISES.find((e) => e.id === log.exerciseId);
      if (!exercise) continue;
      perMuscle.set(exercise.primaryMuscle, (perMuscle.get(exercise.primaryMuscle) ?? 0) + 1);
    }
    const ranked = [...perMuscle.entries()].sort((a, b) => b[1] - a[1]).map(([muscle]) => muscle);
    const muscles =
      ranked.length > 0 ? { primary: ranked[0], secondary: ranked.slice(1, 4) } : null;

    setStep({
      kind: "done",
      tonnage,
      sets: logs.length,
      minutes: durationMin,
      exerciseCount: new Set(logs.map((l) => l.exerciseId)).size,
      muscles,
    });
    void trySync();
  }

  if (busy) {
    return (
      <div className="screen">
        <p className="card__text">Считаю план…</p>
      </div>
    );
  }

  if (step.kind === "brief") {
    const today = todayIso();
    const todayWeekday = isoWeekday(today);
    const mondayOffset = todayWeekday - 1;
    const planned = plannedDayFor(week, today);
    const streak = streakWeeks([...doneDates], today);
    const muscles = planned === "rest" ? null : isActivity(planned) ? null : DAY_MUSCLES[planned];
    const todayTitle = planned === "rest"
      ? "Отдых"
      : isActivity(planned)
        ? `${ACTIVITY_ICONS[planned]} ${ACTIVITY_LABELS[planned]}`
        : DAY_TYPE_LABELS[planned];
    const todayHint =
      planned === "rest"
        ? "По недельному плану отдых — но если есть силы, соберём тренировку"
        : isActivity(planned)
          ? `Кардио по плану: ${ACTIVITY_LABELS[planned]}`
          : "Соберём план: сон, болезненность, время";

    const cardioActions = (
      <section className="today-cardio" aria-label="Записать кардио">
        <h2 className="lbl2">Записать кардио</h2>
        <div className="cardio-actions">
          {(["run", "swim", "bike"] as const).map(activity => (
            <button key={activity} type="button" className="chip"
              onClick={() => setCardioOpen(activity)}><span aria-hidden="true">{ACTIVITY_ICONS[activity]}</span> {ACTIVITY_LABELS[activity]}</button>
          ))}
        </div>
        {lastCardio && <p className="hint" role="status">{lastCardio} · {
          sync.kind === "ok" ? "Сверено с таблицей" :
          sync.kind === "sending" ? "Отправляю в таблицу…" :
          sync.kind === "error" ? sync.message : "На телефоне"
        }</p>}
        {lastCardio && sync.kind === "error" && (
          <button className="chip" onClick={() => void trySync()}>Повторить отправку</button>
        )}
      </section>
    );

    return (
      <div className="screen">
        {cardioOpen && (
          <CardioSheet initialType={cardioOpen}
            onSave={async (draft) => {
              if (await saveCardio(draft)) {
                setLastCardio(ACTIVITY_LABELS[draft.activity] + " · " + draft.distanceKm.toLocaleString("ru-RU") + " км");
                setCardioOpen(null);
                return true;
              }
              return false;
            }}
            onClose={() => setCardioOpen(null)}
          />
        )}

        {active && (
          <div className="screen">
            <section className="card">
              <div className="today-row" onClick={resumeActive} role="button" tabIndex={0}>
                <span className="lrow-i">▶</span>
                <div>
                  <div className="lbl2">Тренировка в процессе</div>
                  <div className="ttl">{active.plan.title}</div>
                  <div className="ss">
                    Начата в{" "}
                    {new Date(active.startedAt).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
                <span className="tag tag--orange">Продолжить</span>
              </div>
              <button
                type="button"
                className="button button--ghost"
                style={{ width: "100%", marginTop: 10 }}
                onClick={() => void cancelActive()}
              >
                Отменить тренировку
              </button>
              {cardioActions}
            </section>
          </div>
        )}

        {!active && (
          <div className="screen">
            {planError && <p className="notice notice--error">{planError}</p>}
            <section className="card">
              <div className="week">
                {WEEKDAY_SHORT.map((label, i) => {
                  const date = addDaysIso(today, i - mondayOffset);
                  const day = i + 1;
                  const isToday = day === todayWeekday;
                  const plannedDay = week[day] ?? "rest";
                  const dot = doneDates.has(date)
                    ? "dot done"
                    : plannedDay !== "rest"
                      ? "dot plan"
                      : "dot";
                  return (
                    <button
                      key={label}
                      type="button"
                      className={isToday ? "wday today" : "wday"}
                      onClick={() => setDayPick(day)}
                      aria-label={`${label}: ${
                        plannedDay === "rest" ? "Отдых"
                          : isActivity(plannedDay)
                            ? `${ACTIVITY_ICONS[plannedDay]} ${ACTIVITY_LABELS[plannedDay]}`
                            : DAY_TYPE_LABELS[plannedDay as keyof typeof DAY_TYPE_LABELS]
                      }`}
                    >
                      <span className="lbl">{label}</span>
                      <span className="num">{Number(date.slice(8, 10))}</span>
                      <span className={dot} />
                    </button>
                  );
                })}
              </div>

              <div
                className="today-row"
                role="button"
                tabIndex={0}
                onClick={() => setBriefOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setBriefOpen(true);
                }}
              >
                <span className={planned === "rest" ? "lrow-i lrow-i--idle" : "lrow-i"}>
                  {planned === "rest" ? "☾" : "▸"}
                </span>
                <div>
                  <div className="lbl2">Сегодня</div>
                  <div className="ttl">{todayTitle}</div>
                  <div className="ss">{todayHint}</div>
                </div>
                {muscles && (
                  <MuscleMap compact primary={muscles.primary} secondary={muscles.secondary} />
                )}
                <span className="tag tag--acc">План</span>
              </div>

              <button
                type="button"
                className="button button--primary"
                style={{ width: "100%", marginTop: 12 }}
                onClick={() => setBriefOpen(true)}
              >
                Собрать план на сегодня
              </button>
              {cardioActions}
            </section>

            {lastWorkout && (
              <section className="card">
                <div className="today-row" style={{ marginTop: 0 }}>
                  <span className="lrow-i lrow-i--idle">✓</span>
                  <div>
                    <div className="lbl2">Последняя тренировка</div>
                    <div className="ttl">{planLabel(lastWorkout.planId)}</div>
                    <div className="ss">
                      {shortDate(lastWorkout.date)} · {lastWorkout.durationMin} мин
                    </div>
                  </div>
                  <span className="tag tag--green">Записана</span>
                </div>
              </section>
            )}

            <section className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="hint">Вес тела</span>
                <button type="button" className="linkbtn" onClick={() => setWeighOpen(true)}>
                  ＋ Взвеситься
                </button>
              </div>
              {lastWeight ? (
                <>
                  <div className="stat__value" style={{ fontSize: 30, marginTop: 4 }}>
                    {lastWeight.weightKg} <span className="hint">кг</span>
                  </div>
                  <div className="hint">{shortDate(lastWeight.date)}</div>
                  {bodyPoints.length >= 2 && (
                    <div className="chart" style={{ marginTop: 8 }}>
                      <LineChart
                        points={bodyPoints}
                        format={(value) => value.toFixed(1)}
                        unit="кг"
                        ariaLabel="Вес тела по замерам"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="hint" style={{ marginTop: 6 }}>
                  Пока нет замеров — нажми «Взвеситься».
                </div>
              )}
            </section>

            <section className="card">
              <div className="today-row" style={{ marginTop: 0 }}>
                <span className="lrow-i">🔥</span>
                <div>
                  <div className="lbl2">Серия</div>
                  <div className="ttl">
                    {streak.current} {weekWord(streak.current)} подряд
                  </div>
                  <div className="ss">Лучшая: {streak.best}</div>
                </div>
              </div>
              <ActivityMonth today={today} dates={doneDates} />
            </section>

            {weighOpen && (
              <WeighInSheet
                initialKg={lastWeight?.weightKg ?? null}
                onSave={(kg) => void saveWeighIn(kg)}
                onClose={() => setWeighOpen(false)}
              />
            )}

            {briefOpen && (
              <div className="modal-backdrop" onClick={() => setBriefOpen(false)}>
                <div
                  className="modal-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Бриф перед тренировкой"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="modal-sheet__close"
                    onClick={() => setBriefOpen(false)}
                    aria-label="Закрыть бриф"
                  >
                    ✕
                  </button>
                  <BriefForm
                    defaultWeightKg={lastWeight?.weightKg ?? null}
                    onDone={(brief) => {
                      setBriefOpen(false);
                      void onBrief(brief);
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {dayPick !== null && (
          <DayPicker
            day={dayPick}
            week={week}
            onPick={(choice) => {
              updateWeek({ ...week, [dayPick]: choice });
              setDayPick(null);
            }}
            onClose={() => setDayPick(null)}
          />
        )}
      </div>
    );
  }

  if (step.kind === "plans") {
    return (
      <PlanPicker
        plans={step.plans}
        readiness={step.readiness}
        emptyNote={
          step.brief.focus && step.brief.focus.length > 0
            ? "Выбранные группы сегодня грузить нельзя: болезненность 7+. Выбери другие мышцы или отдохни — это не лень, это восстановление."
            : undefined
        }
        onPick={(plan) => onPick(plan, step.readiness.score)}
        onBack={() => setStep({ kind: "brief" })}
      />
    );
  }

  if (step.kind === "workout") {
    return (
      <WorkoutRunner
        plan={step.plan}
        exercises={EXERCISES}
        workoutId={step.workoutId}
        startedAt={step.startedAt}
        initialIndex={step.index}
        initialLogs={step.logs}
        onProgress={(index, logs, items) => {
          if (!active) return;
          const updated: ActiveSession = {
            ...active,
            index,
            logs,
            plan: { ...active.plan, items },
          };
          setActive(updated);
          void saveActiveSession(updated);
        }}
        onFinish={(logs, minutes) =>
          onFinish(logs, minutes, step.plan, step.workoutId, step.readiness)
        }
        onCancel={() => {
          void clearActiveSession();
          setActive(null);
          setStep({ kind: "brief" });
        }}
      />
    );
  }

  return (
    <div className="screen">
      <h1 className="screen__title">Тренировка завершена</h1>
      {step.muscles && (
        <section className="card">
          <h2 className="card__title">Что только что качали</h2>
          <MuscleMap primary={step.muscles.primary} secondary={step.muscles.secondary} />
        </section>
      )}
      <section className="card">
        <div className="stats">
          <div className="stat">
            <span className="stat__value">{Math.round(step.tonnage)}</span>
            <span className="stat__label">кг тоннажа</span>
          </div>
          <div className="stat">
            <span className="stat__value">{step.sets}</span>
            <span className="stat__label">подходов</span>
          </div>
          <div className="stat">
            <span className="stat__value">{step.exerciseCount}</span>
            <span className="stat__label">упражнений</span>
          </div>
          <div className="stat">
            <span className="stat__value">{step.minutes}</span>
            <span className="stat__label">минут</span>
          </div>
        </div>
      </section>
      <p
        className={
          sync.kind === "error"
            ? "notice notice--warn"
            : sync.kind === "ok"
              ? "notice notice--ok"
              : "hint"
        }
      >
        {sync.kind === "ok"
          ? `Данные в локальной базе и в Google Sheets (${sync.total} записей).`
          : sync.kind === "sending"
            ? "Данные в локальной базе. Отправляю в таблицу…"
            : sync.kind === "error"
              ? `Данные в локальной базе, в таблицу не ушли: ${sync.message}. Отправим позже.`
              : "Данные в локальной базе. Синк с Google Sheets не настроен — включается в «Настройках»."}
      </p>
      {sync.kind === "error" && (
        <button type="button" className="button button--ghost" onClick={() => void trySync()}>
          Отправить ещё раз
        </button>
      )}
      <button
        type="button"
        className="button button--primary"
        onClick={() => {
          setSync({ kind: "idle" });
          setStep({ kind: "brief" });
        }}
      >
        Завершить и на главную
      </button>
    </div>
  );
}
