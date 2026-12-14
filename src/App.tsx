import { useEffect, useState } from "react";
import { AlertCircle, BarChart3, Briefcase, Cloud, CloudOff, Eye, LayoutDashboard, Loader2, LogOut, RefreshCw } from "lucide-react";
import { api } from "./api/client";
import Dashboard from "./components/Dashboard";
import LoginScreen from "./components/LoginScreen";
import MarketTab from "./components/MarketTab";
import PortfolioTab from "./components/PortfolioTab";
import WatchlistTab from "./components/WatchlistTab";
import { useAppData } from "./hooks/useAppData";
import type { ActionItem, AlertItem } from "./types/investment";

type Tab = "dash" | "portfolio" | "watch" | "market";
const TABS: { key: Tab; label: string; icon: typeof Briefcase }[] = [
  { key: "dash", label: "Tổng quan", icon: LayoutDashboard },
  { key: "portfolio", label: "Danh mục", icon: Briefcase },
  { key: "watch", label: "Theo dõi", icon: Eye },
  { key: "market", label: "Thị trường", icon: BarChart3 },
];

function Shell({ mock, onLogout }: { mock: boolean; onLogout: () => void }) {
  const { model, loading, screenerLoading, error, syncStatus, reload, reloadScreener, runAction } = useAppData();
  const [tab, setTab] = useState<Tab>("dash");
  const [focus, setFocus] = useState<string | null>(null);

  const isMockMode = model ? model.data.sync.mode === "mock" : mock;
  const mockReason = model?.data.sync.reason;

  function openAlert(a: AlertItem) {
    if (a.kind === "WATCH_ZONE" || a.kind === "WATCH_BREAKOUT") setTab("watch");
    else setTab("portfolio");
  }

  function selectAction(item: ActionItem) {
    if (item.label === "MUA THĂM DÒ" || item.label === "CHỜ") {
      setTab("watch");
    } else if (item.label === "BÁN CẮT LỖ" || item.label === "CHỐT LỜI 1 PHẦN" || item.label === "GHIM HÀNG") {
      setTab("portfolio");
    } else {
      setTab("portfolio");
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl md:max-w-5xl">
      {/* Tiêu đề + thanh 4 Tab dạng sticky top bar cố định trên đầu trang (tránh huy hiệu Netlify ở đáy màn hình) */}
      <div className="sticky top-0 z-30 border-b border-ink-600 bg-ink-900/95 backdrop-blur">
        <header className="flex items-center justify-between gap-2 px-4 py-2.5">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-1.5 text-base font-extrabold">
              <span>Danh mục đầu tư</span>
              {isMockMode ? (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">MOCK</span>
              ) : (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">SHEETS</span>
              )}
            </h1>
            <div className="mt-0.5 flex items-center gap-1 text-[11px]">
              {syncStatus.status === "saving" && (
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <Loader2 size={11} className="animate-spin" /> Đang lưu lên {isMockMode ? "bộ nhớ mẫu" : "Google Sheets"}…
                </span>
              )}
              {syncStatus.status === "synced" && (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Cloud size={11} />
                  {isMockMode ? "Dữ liệu mẫu" : "Đã đồng bộ Google Sheets"}
                  {syncStatus.lastSyncedAt ? ` lúc ${syncStatus.lastSyncedAt}` : ""}
                </span>
              )}
              {syncStatus.status === "error" && (
                <span className="inline-flex items-center gap-1 text-rose-400">
                  <CloudOff size={11} /> Lỗi đồng bộ — kiểm tra kết nối
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              className="btn-ghost !min-h-[40px] !px-3"
              onClick={() => { void reload(true); void reloadScreener(); }}
              aria-label="Tải lại"
              title="Làm mới giá, FA & tin tức"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            <button className="btn-ghost !min-h-[40px] !px-3" onClick={onLogout} aria-label="Đăng xuất">
              <LogOut size={16} />
            </button>
          </div>
        </header>

        <nav aria-label="Điều hướng chính" className="border-t border-ink-700/80 px-2">
          <ul className="grid grid-cols-4">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <li key={key}>
                  <button
                    onClick={() => { setFocus(null); setTab(key); }}
                    className={`flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 border-b-2 text-[11px] font-semibold transition sm:flex-row sm:gap-1.5 sm:text-xs ${
                      active
                        ? "border-emerald-400 text-emerald-400"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      {/* Khoảng đệm dưới pb-16 để nội dung cuối trang không bị che bởi huy hiệu Netlify trên điện thoại */}
      <main className="px-4 pb-16 pt-4">
        {isMockMode && model && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-400" />
            <div>
              <b>Đang chạy chế độ dữ liệu mẫu (MOCK).</b>{" "}
              {mockReason ?? "Thiếu cấu hình Google Sheets."}{" "}
              Nhập đủ biến môi trường Google Sheets trên Netlify để bật lưu trữ & đồng bộ 2 chiều thật.
            </div>
          </div>
        )}

        {syncStatus.status === "error" && syncStatus.error && (
          <div className="card mb-4 border-rose-500 text-sm text-rose-300" role="alert">
            ⚠ Không thể đồng bộ Google Sheets: {syncStatus.error}
          </div>
        )}

        {error && syncStatus.status !== "error" && (
          <div className="card mb-4 border-rose-500 text-sm text-rose-300" role="alert">{error}</div>
        )}

        {!model && loading && <p className="py-16 text-center text-slate-400">Đang tải dữ liệu…</p>}
        {model && tab === "dash" && <Dashboard model={model} onOpenAlert={openAlert} onSelectAction={selectAction} />}
        {model && tab === "portfolio" && <PortfolioTab model={model} runAction={runAction} />}
        {model && tab === "watch" && (
          <WatchlistTab
            model={model}
            runAction={runAction}
            screenerLoading={screenerLoading}
            reloadScreener={reloadScreener}
          />
        )}
        {model && tab === "market" && <MarketTab model={model} focus={focus} key={focus ?? "all"} />}

        <p className="mt-8 text-center text-[11px] text-slate-500">
          Công cụ hỗ trợ ra quyết định. Nhà đầu tư tự chịu trách nhiệm cho quyết định giao dịch cuối cùng.
        </p>
      </main>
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
