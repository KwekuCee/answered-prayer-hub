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

    ].filter(Boolean),
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
