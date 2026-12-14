import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev-only: phục vụ /api/* bằng chính các Netlify Functions (Request → Response)
 * để chạy `npm run dev` không cần netlify-cli. Khi deploy, Netlify xử lý các route này.
 */
function netlifyFunctionsDev(): Plugin {
  return {
    name: "netlify-functions-dev",
    apply: "serve",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;
      process.env.MOCK_MODE ??= "true";

      server.middlewares.use(async (req, res, next) => {
        const m = /^\/api\/(auth|sheets|ai-analyze)(\?.*)?$/.exec(req.url ?? "");
        if (!m) return next();
        try {
          const mod = await server.ssrLoadModule(`/netlify/functions/${m[1]}.ts`);
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
          const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, {
            method: req.method,
            headers,
            body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
          });
          const response: Response = await (mod.default as (r: Request) => Promise<Response>)(request);
          res.statusCode = response.status;
          const setCookies = response.headers.getSetCookie();
          response.headers.forEach((value, key) => {
            if (key !== "set-cookie") res.setHeader(key, value);
          });
          if (setCookies.length) res.setHeader("set-cookie", setCookies);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          server.config.logger.error(String(e));
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Dev function error" }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), netlifyFunctionsDev()],
  server: { host: true, port: 5173 },
  test: { include: ["src/**/*.test.ts", "netlify/**/*.test.ts"], environment: "node" },
});
