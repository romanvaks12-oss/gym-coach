import { useEffect, useState } from "react";
import { DAY_TYPE_LABELS } from "../core/plan";
import {
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  DEFAULT_WEEK_PLAN,
  WEEKDAY_SHORT,
  isActivity,
  isoWeekday,
  type PlannedDay,
  type WeekPlan,
} from "../core/weekplan";
import { loadWeekPlan, saveWeekPlan } from "../storage/weekplan";
import DayPicker from "../components/DayPicker";

/**
 * Вкладка «План»: неделя списком, как в openGym — день, тип тренировки, подпись.
 * Нажатие на день открывает шторку: поставить, поменять или снять тренировку.
 */
export default function PlanScreen({
  todayIso,
  onStart,
}: {
  todayIso: string;
  onStart: () => void;
}) {
  const [week, setWeek] = useState<WeekPlan>(DEFAULT_WEEK_PLAN);
  const [dayPick, setDayPick] = useState<number | null>(null);

  useEffect(() => {
    loadWeekPlan().then(setWeek).catch(() => setWeek(DEFAULT_WEEK_PLAN));
  }, []);

  function update(next: WeekPlan) {
    setWeek(next);
    void saveWeekPlan(next);
  }

  function pick(choice: PlannedDay) {
    if (dayPick === null) return;
    update({ ...week, [dayPick]: choice });
    setDayPick(null);
  }

  const today = isoWeekday(todayIso);

  return (
    <div className="screen">
      <div>
        <h1 className="screen__title">План</h1>
        <p className="hint">
          Ваш недельный распорядок: нажмите на день, чтобы поставить, поменять или снять тренировку.
        </p>
      </div>

      <section className="card plan-list">
        {WEEKDAY_SHORT.map((label, index) => {
          const day = index + 1;
          const value = week[day] ?? "rest";
          const isToday = day === today;
          return (
            <button
              key={label}
              type="button"
              className={`plan-row${isToday ? " plan-row--today" : ""}`}
              onClick={() => setDayPick(day)}
            >
              <span className="plan-row__day">{label}</span>
              <span className={value === "rest" ? "lrow-i lrow-i--idle" : "lrow-i"}>
                {value === "rest" ? "☾" : isActivity(value) ? ACTIVITY_ICONS[value] : "▸"}
              </span>
              <span className="plan-row__text">
                <span className="plan-row__title">
                  {value === "rest"
                    ? "День отдыха"
                    : isActivity(value)
                      ? ACTIVITY_LABELS[value]
                      : DAY_TYPE_LABELS[value]}
                </span>
                <span className="plan-row__sub">
                  {value === "rest"
                    ? "Нажмите, чтобы что-нибудь запланировать"
                    : isActivity(value)
                      ? "Активность без зала"
                      : "План соберётся по самочувствию"}
                </span>
              </span>
              <span className="plan-row__chev">›</span>
            </button>
          );
        })}
      </section>

      {week[today] !== "rest" && (
        <button type="button" className="button button--primary" onClick={onStart}>
          Начать тренировку
        </button>
      )}

      {dayPick !== null && (
        <DayPicker
          day={dayPick}
          week={week}
          onPick={pick}
          onClose={() => setDayPick(null)}
        />
      )}
    </div>
  );
}
