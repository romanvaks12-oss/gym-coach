import { isoWeekNumber } from "./core/analytics";
import { useState } from "react";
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
          {settingsOpen ? (
            <SettingsScreen onBack={() => setSettingsOpen(false)} />
          ) : (
            <>
              {tab === "home" && <TodayScreen startRequest={startSignal} />}
              {tab === "plan" && <PlanScreen todayIso={today} onStart={start} />}
              {tab === "stats" && <ProgressScreen />}
              {tab === "exercises" && <CatalogScreen />}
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
                onClick={() => setTab(t.id)}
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
                onClick={() => setTab(t.id)}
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
