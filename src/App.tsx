import { isoWeekNumber } from "./core/analytics";
import type { ActiveSession } from "./types";
import type { PlanItem } from "./core/plan";
import { loadActiveSession, saveActiveSession, clearActiveSession } from "./storage/db";
import { useEffect, useRef, useState } from "react";
import AccessGate from "./components/AccessGate";
import TodayScreen from "./screens/TodayScreen";
import PlanScreen from "./screens/PlanScreen";
import CatalogScreen from "./screens/CatalogScreen";
import ProgressScreen from "./screens/ProgressScreen";
import SettingsScreen from "./screens/SettingsScreen";
import { todayIso } from "./core/dates";

type Tab = "home" | "plan" | "stats" | "exercises";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Дом", icon: "⌂" },
  { id: "plan", label: "План", icon: "▦" },
  { id: "stats", label: "Статистика", icon: "▥" },
  { id: "exercises", label: "Упражнения", icon: "◍" },
];

function todayLabel(): string {
  return new Date().toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export default function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Растёт при нажатии на «Начать» — экран «Дом» открывает бриф */
  const [startSignal, setStartSignal] = useState(0);
  const [today] = useState(() => todayIso());

  const [active, setActive] = useState<ActiveSession | null>();
  const [storageError, setStorageError] = useState(false);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    loadActiveSession().then(session => {
      if (alive) setActive(session);
    }).catch(() => setStorageError(true));
    return () => { alive = false; };
  }, []);
  const previous = useRef<ActiveSession | null>();
  useEffect(() => {
    const loaded = previous.current !== undefined;
    previous.current = active;
    if (!loaded || active === undefined) return;
    writes.current = writes.current
      .then(() => active ? saveActiveSession(active) : clearActiveSession())
      .then(() => setStorageError(false))
      .catch(() => setStorageError(true));
  }, [active]);

  function append(item: PlanItem) {
    setActive(current => {
      if (!current || current.workoutId !== active?.workoutId ||
          current.plan.items.some(entry => entry.exerciseId === item.exerciseId)) return current;
      return { ...current, plan: { ...current.plan, items: [...current.plan.items, item] } };
    });
  }

  function start() {
    setSettingsOpen(false);
    setTab("home");
    setStartSignal((n) => n + 1);
  }

  return (
    <AccessGate>
      <div className={tab === "stats" && !settingsOpen ? "app app--wide" : "app"}>
        <header className="hdr">
          <div>
            <h1>{settingsOpen ? "Настройки" : "Gym Coach"}</h1>
            <div className="sub">{todayLabel()} · неделя {isoWeekNumber(todayIso())}</div>
          </div>
          {!settingsOpen && (
            <button
              type="button"
              className="iconbtn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Настройки"
            >
              ⚙
            </button>
          )}
        </header>

        <main className="content">
          {storageError && <p role="alert">Ошибка локального хранилища. Проверь доступное место.</p>}
          {active !== undefined && (active || (tab === "home" && !settingsOpen)) && (
            <div hidden={tab !== "home" || settingsOpen}>
              <TodayScreen startRequest={startSignal} active={active} setActive={setActive} append={append} />
            </div>
          )}
          {settingsOpen ? (
            <SettingsScreen onBack={() => setSettingsOpen(false)} />
          ) : (
            <>
              {tab === "plan" && <PlanScreen todayIso={today} onStart={start} />}
              {tab === "stats" && <ProgressScreen />}
              {tab === "exercises" && <CatalogScreen active={active} append={append} onReturn={start} />}
            </>
          )}
        </main>

        {!settingsOpen && (
          <nav className="tabbar tabbar--five">
            {TABS.slice(0, 2).map((t) => (
              <button
                key={t.id}
                type="button"
                className={t.id === tab ? "tab tab--active" : "tab"}
                onClick={() => { setStartSignal(0); setTab(t.id); }}
                aria-current={t.id === tab}
              >
                <span className="tab__icon" aria-hidden="true">
                  {t.icon}
                </span>
                <span className="tab__label">{t.label}</span>
              </button>
            ))}

            <button type="button" className="tab-start" onClick={start} aria-label="Начать тренировку">
              ▶
            </button>

            {TABS.slice(2).map((t) => (
              <button
                key={t.id}
                type="button"
                className={t.id === tab ? "tab tab--active" : "tab"}
                onClick={() => { setStartSignal(0); setTab(t.id); }}
                aria-current={t.id === tab}
              >
                <span className="tab__icon" aria-hidden="true">
                  {t.icon}
                </span>
                <span className="tab__label">{t.label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </AccessGate>
  );
}
