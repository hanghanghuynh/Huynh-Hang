import { spawn } from "node:child_process";

const srv = spawn("node", ["node_modules/vite/bin/vite.js", "--port", "5199"], { stdio: "ignore" });
const u = "http://localhost:5199";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const to = setTimeout(() => { console.log("TIMEOUT"); srv.kill(); process.exit(1); }, 40000);
try {
  await sleep(4000);
  let r = await fetch(`${u}/api/sheets?resource=all`);
  console.log("unauth", r.status);
  r = await fetch(`${u}/api/auth`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "0000" }) });
  console.log("badpin", r.status);
  r = await fetch(`${u}/api/auth`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: "1234" }) });
  const cookie = r.headers.getSetCookie()[0].split(";")[0];
  console.log("login", r.status, r.headers.getSetCookie()[0].replace(/=[^;]+/, "=***"));
  const H = { cookie, "content-type": "application/json" };
  const all = await (await fetch(`${u}/api/sheets?resource=all`, { headers: H })).json();
  console.log("portfolio", all.portfolio.length, "mock", all.mock);
  const body = JSON.stringify({ trigger: "manual", payload: { ticker: "HPG", strategy: "SWING", asset_type: "STOCK", rule_status: "RED", rule_reasons: ["x"], rule_reason_codes: ["STOP_LOSS_HIT"], rule_action: "CẮT LỖ", position: null, market: null, fundamentals: null, news: [] } });
  for (const t of ["manual", "manual"]) {
    const j = await (await fetch(`${u}/api/ai-analyze`, { method: "POST", headers: H, body })).json();
    console.log("ai cached:", j.cached, "|", j.result?.action_plan, "|", j.result?.disclaimer?.slice(0, 30));
  }
  const auto = await (await fetch(`${u}/api/ai-analyze`, { method: "POST", headers: H, body: body.replace("HPG", "VNM").replace('"manual"', '"auto"') })).json();
  console.log("auto (disabled):", JSON.stringify(auto));
  const c = await (await fetch(`${u}/api/sheets?resource=candles&ticker=HPG`, { headers: H })).json();
  console.log("candles", c.candles.length);
  const cl = await (await fetch(`${u}/api/sheets`, { method: "POST", headers: H, body: JSON.stringify({ action: "close_position", id: "p01", price: 25800, reason: "test" }) })).json();
  console.log("close", JSON.stringify(cl.result));
  const bad = await fetch(`${u}/api/sheets`, { method: "POST", headers: H, body: JSON.stringify({ action: "upsert_position", data: { ticker: "x!" } }) });
  console.log("invalid", bad.status);
} finally {
  clearTimeout(to);
  srv.kill();
}
