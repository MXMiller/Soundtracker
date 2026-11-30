import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build, defineConfig, type Plugin } from "vite";

type OfflineAssets = { appCode: string; styleSheets: string[] };

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function offlineAssetsEndpoint(): Plugin {
  let offlineAssetsPromise: Promise<OfflineAssets> | undefined;

  return {
    name: "soundtracker-offline-download-assets",
    configureServer(server) {
      server.middlewares.use("/__soundtracker_offline_assets", (request, response, next) => {
        if (request.method !== "GET") {
          next();
          return;
        }

        offlineAssetsPromise ??= (async () => {
          const result = await build({
            configFile: false,
            root: projectRoot,
            mode: "production",
            plugins: [react()],
            build: {
              write: false,
              assetsInlineLimit: Number.POSITIVE_INFINITY,
              cssCodeSplit: false,
              rollupOptions: {
                input: path.resolve(projectRoot, "index.html"),
              },
            },
          });
          const outputs = Array.isArray(result) ? result : [result];
          const files = outputs.flatMap((output) => output.output);
          const appChunk = files.find((file) => file.type === "chunk" && file.isEntry);
          const styleSheets = files
            .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
            .map((file) => typeof file.source === "string"
              ? file.source
              : new TextDecoder().decode(file.source));
          if (!appChunk || appChunk.type !== "chunk" || !styleSheets.length) {
            throw new Error("The offline app bundle could not be created.");
          }
          return { appCode: appChunk.code, styleSheets };
        })();

        void offlineAssetsPromise.then((assets) => {
          response.setHeader("Content-Type", "application/json; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.end(JSON.stringify(assets));
        }).catch((error: unknown) => {
          offlineAssetsPromise = undefined;
          response.statusCode = 500;
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
          response.end(error instanceof Error ? error.message : "Could not build the offline app.");
        });
      });
    },
  };
}

export default defineConfig({ plugins: [react(), offlineAssetsEndpoint()] });
