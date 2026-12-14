import { useState } from "react";
import { Lock } from "lucide-react";
import { api } from "../api/client";

export default function LoginScreen({ onSuccess, mock }: { onSuccess: () => void; mock: boolean }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api.login(pin);
      onSuccess();
    } catch (x) {
      setErr((x as Error).message);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex flex-col items-center gap-2">
          <div className="rounded-full bg-emerald-500/15 p-3 text-emerald-400"><Lock size={28} /></div>
          <h1 className="text-lg font-bold">Quản trị Danh mục Đầu tư</h1>
          <p className="text-sm text-slate-400">Nhập mã PIN để tiếp tục</p>
        </div>
        <input
          className="input text-center text-2xl tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          maxLength={64}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          aria-label="Mã PIN"
        />
        {err && <p className="text-center text-sm text-rose-400" role="alert">{err}</p>}
        <button className="btn-primary w-full" disabled={busy || pin.length === 0}>{busy ? "Đang kiểm tra…" : "Đăng nhập"}</button>
        {mock && <p className="text-center text-xs text-amber-400">Chế độ MOCK: PIN mặc định 1234 (nếu chưa cấu hình APP_PIN / APP_PIN_HASH)</p>}
      </form>
    </div>
  );
}
