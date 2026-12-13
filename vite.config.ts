import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

function deploymentVersionPlugin(buildId: string): Plugin {
  const payload = JSON.stringify({
    buildId,
    builtAt: new Date().toISOString(),
  });

  return {
    name: "ksw-deployment-version",
    configureServer(server) {
      server.middlewares.use("/version.json", (_req, res) => {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.end(payload);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: payload,
      });
    },
  };
}

function devApiPlugin(): Plugin {
  const routes: Record<string, string> = {
    "/api/alerts": "/api/alerts.ts",
    "/api/online_attendance": "/api/online_attendance.ts",
    "/api/send_prayer_mail": "/api/send_prayer_mail.ts",
    "/api/online_reminders": "/api/online_reminders.ts",
    "/api/sms_broadcast": "/api/sms_broadcast.ts",
    "/api/live_audience": "/api/live_audience.ts",
  };

  return {
    name: "ksw-dev-api-routes",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || "").split("?")[0];
        const modulePath = routes[pathname];
        if (!modulePath) {
          next();
          return;
        }
        try {
          const mod = await server.ssrLoadModule(modulePath);
          const handler = mod?.default;
          if (typeof handler !== "function") {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Invalid API handler for ${pathname}` }));
            return;
          }
          await handler(req, res);
        } catch (err) {
          console.error(`Local API route ${pathname} error:`, err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : "Local API handler failed",
              }),
            );
          }
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const appBuildId =
    process.env.VITE_APP_BUILD_ID ||
    (mode === "production"
      ? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      : "dev");

  return {
    define: {
      __APP_BUILD_ID__: JSON.stringify(appBuildId),
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR === "true" ? false : { overlay: false },
    },
    preview: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
    },
    plugins: [
      react(),
      mode === "development" && componentTagger(),
      deploymentVersionPlugin(appBuildId),
      mode === "development" && devApiPlugin(),
    ].filter(Boolean),
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
