import { useEffect, useState } from "react";
import { BarChart3, Briefcase, Eye, LayoutDashboard, LogOut, RefreshCw } from "lucide-react";
import { api } from "./api/client";
import Dashboard from "./components/Dashboard";
import LoginScreen from "./components/LoginScreen";
import MarketTab from "./components/MarketTab";
import PortfolioTab from "./components/PortfolioTab";
import WatchlistTab from "./components/WatchlistTab";
import { useAppData } from "./hooks/useAppData";
import type { AlertItem } from "./types/investment";

type Tab = "dash" | "portfolio" | "watch" | "market";
const TABS: { key: Tab; label: string; icon: typeof Briefcase }[] = [
  { key: "dash", label: "Tổng quan", icon: LayoutDashboard },
  { key: "portfolio", label: "Danh mục", icon: Briefcase },
  { key: "watch", label: "Theo dõi", icon: Eye },
  { key: "market", label: "Thị trường", icon: BarChart3 },
];

function Shell({ mock, onLogout }: { mock: boolean; onLogout: () => void }) {
  const { model, loading, error, reload } = useAppData();
  const [tab, setTab] = useState<Tab>("dash");
  const [focus, setFocus] = useState<string | null>(null);

  function openAlert(a: AlertItem) {
    if (a.kind === "WATCH_ZONE" || a.kind === "WATCH_BREAKOUT") setTab("watch");
    else setTab("portfolio");
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl md:max-w-5xl">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink-600 bg-ink-900/95 px-4 py-3 backdrop-blur">
        <h1 className="text-base font-extrabold">Danh mục đầu tư {mock && <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">MOCK</span>}</h1>
        <div className="flex gap-2">
          <button className="btn-ghost !min-h-[40px] !px-3" onClick={() => void reload()} aria-label="Tải lại"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
          <button className="btn-ghost !min-h-[40px] !px-3" onClick={onLogout} aria-label="Đăng xuất"><LogOut size={16} /></button>
        </div>
      </header>

      <main className="pb-safe px-4 pt-4">
        {error && <div className="card mb-4 border-rose-500 text-sm text-rose-300" role="alert">{error}</div>}
        {!model && loading && <p className="py-16 text-center text-slate-400">Đang tải dữ liệu…</p>}
        {model && tab === "dash" && <Dashboard model={model} onOpenAlert={openAlert} />}
        {model && tab === "portfolio" && <PortfolioTab model={model} reload={reload} />}
        {model && tab === "watch" && <WatchlistTab model={model} reload={reload} />}
        {model && tab === "market" && <MarketTab model={model} focus={focus} key={focus ?? "all"} />}
        <p className="mt-8 text-center text-[11px] text-slate-500">Công cụ hỗ trợ ra quyết định. Nhà đầu tư tự chịu trách nhiệm cho quyết định giao dịch cuối cùng.</p>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-600 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto flex max-w-3xl md:max-w-5xl">
          {TABS.map(({ key, label, icon: Icon }) => (
            <li key={key} className="flex-1">
              <button onClick={() => { setFocus(null); setTab(key); }} className={`flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 text-[11px] ${tab === key ? "text-emerald-400" : "text-slate-400"}`} aria-current={tab === key ? "page" : undefined}>
                <Icon size={22} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export default function App() {
  const [state, setState] = useState<{ ready: boolean; auth: boolean; mock: boolean }>({ ready: false, auth: false, mock: false });

  useEffect(() => {
    api.session().then((s) => setState({ ready: true, auth: s.authenticated, mock: s.mock })).catch(() => setState({ ready: true, auth: false, mock: false }));
  }, []);

  if (!state.ready) return <p className="py-24 text-center text-slate-400">Đang khởi động…</p>;
  if (!state.auth) return <LoginScreen mock={state.mock} onSuccess={() => setState((s) => ({ ...s, auth: true }))} />;
  return <Shell mock={state.mock} onLogout={() => void api.logout().finally(() => setState((s) => ({ ...s, auth: false })))} />;
}
