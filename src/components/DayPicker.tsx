import { ACTIVITY_ICONS, ACTIVITY_LABELS } from "../core/weekplan";
import { DAY_TYPE_LABELS } from "../core/plan";
import { isActivity, WEEKDAY_SHORT, type PlannedDay, type WeekPlan } from "../core/weekplan";

/**
 * Шторка «что тренируем в этот день»: одна и та же на главной и на вкладке «План».
 * Группировка: зал → кардио → отдых — как в openGym.
 */
export default function DayPicker({
  day,
  week,
  onPick,
  onClose,
}: {
  day: number;
  week: WeekPlan;
  onPick: (choice: PlannedDay) => void;
  onClose: () => void;
}) {
  const current = week[day] ?? "rest";

  /** Группировка для UI: зал → кардио → отдых */
  const groups: { label: string; items: PlannedDay[] }[] = [
    { label: "Зал", items: ["chest", "back", "legs"] },
    { label: "Кардио", items: ["run", "swim", "bike"] },
    { label: "Отдых", items: ["rest"] },
  ];

  return (
    <div className="bottomsheet-backdrop" onClick={onClose}>
      <div className="bottomsheet" onClick={(event) => event.stopPropagation()}>
        <h2 className="bottomsheet__title">{WEEKDAY_SHORT[day - 1]}: что тренируем</h2>
        {groups.map((group) => (
          <div key={group.label} className="bottomsheet__block">
            <span className="bottomsheet__subtitle">{group.label}</span>
            {group.items.map((choice) => {
              const isActive = current === choice;
              return (
                <button
                  key={choice}
                  type="button"
                  className={isActive ? "bottomsheet__option bottomsheet__option--active" : "bottomsheet__option"}
                  onClick={() => onPick(choice)}
                >
                  <span>
                    {choice === "rest" ? "Отдых" : isActivity(choice)
                      ? `${ACTIVITY_ICONS[choice]} ${ACTIVITY_LABELS[choice]}`
                      : DAY_TYPE_LABELS[choice as keyof typeof DAY_TYPE_LABELS]}
                  </span>
                  {isActive && <span>✓</span>}
                </button>
              );
            })}
          </div>
        ))}
        <button type="button" className="button button--ghost" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
