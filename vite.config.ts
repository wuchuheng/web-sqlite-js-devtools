import { defineConfig, type Plugin } from "vite";
import { crx } from "@crxjs/vite-plugin";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { readFileSync } from "node:fs";

import manifest from "./src/manifest";
import sdk from "./sdk/package.json";

const licenses: Plugin = {
  name: "include-licenses",
  generateBundle() {
    for (const [fileName, source] of [
      ["LICENSE", "LICENSE"],
      ["fflate.LICENSE.txt", "node_modules/fflate/LICENSE"],
      ["sql-formatter.LICENSE.txt", "node_modules/sql-formatter/LICENSE"],
      ["nearley.LICENSE.txt", "node_modules/nearley/LICENSE.txt"],
      [
        "sqlite-wasm.LICENSE.txt",
        "node_modules/@sqlite.org/sqlite-wasm/LICENSE.md",
      ],
      ["web-sqlite-js.LICENSE.txt", "node_modules/web-sqlite-js/LICENSE"],
      [
        "tanstack-react-virtual.LICENSE.txt",
        "node_modules/@tanstack/react-virtual/LICENSE",
      ],
      [
        "tanstack-virtual-core.LICENSE.txt",
        "node_modules/@tanstack/virtual-core/LICENSE",
      ],
    ]) {
      this.emitFile({
        type: "asset",
        fileName,
        source: readFileSync(source),
      });
    }
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === "build" && mode === "sdk") {
    return {
      base: "./",
      publicDir: false,
      define: { "import.meta.env.SQLITE_SDK": JSON.stringify(sdk.version) },
      resolve: { alias: { "@": path.resolve(__dirname, "src") } },
      build: {
        outDir: "sdk/dist",
        rollupOptions: {
          input: { panel: "panel.html", offscreen: "src/sdk/offscreen.ts" },
          output: { entryFileNames: "[name].js" },
        },
      },
      plugins: [
        tailwindcss(),
        react(),
        licenses,
        {
          name: "offscreen-panel",
          transformIndexHtml: {
            order: "pre",
            handler: (html) =>
              html
                .replace("./src/devtools/index.tsx", "./src/sdk/panel.ts")
                .replace("/img/logo.svg", "./img/logo.svg"),
          },
          generateBundle() {
            this.emitFile({
              type: "asset",
              fileName: "devtools.js",
              source: readFileSync("src/sdk/devtools.js"),
            });
            this.emitFile({
              type: "asset",
              fileName: "img/logo.svg",
              source: readFileSync("public/img/logo.svg"),
            });
          },
        },
      ],
    };
  }
  return {
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      hmr: {
        host: "localhost",
        protocol: "ws",
      },
    },
    build: {
      emptyOutDir: true,
      // CRXJS replaces the output with development loaders while Vite is serving.
      outDir: command === "serve" ? "build-dev" : "build",
      modulePreload: {
        polyfill: false,
      },
      rollupOptions: {
        input: {
          offscreen: path.resolve(__dirname, "offscreen.html"),
          devtools: path.resolve(__dirname, "devtools.html"),
          panel: path.resolve(__dirname, "panel.html"),
        },
        output: {
          chunkFileNames: "assets/chunk-[hash].js",
        },
      },
    },
    plugins: [tailwindcss(), crx({ manifest }), react(), licenses],
  };
});
