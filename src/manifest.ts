import { defineManifest } from "@crxjs/vite-plugin";
import packageData from "../package.json";

//@ts-ignore
const isDev = process.env.NODE_ENV == "development";

export default defineManifest({
  name: `${packageData.displayName || packageData.name}${isDev ? ` ➡️ Dev` : ""}`,
  description: packageData.description,
  version: packageData.version.replace("-beta.", "."),
  version_name: packageData.version,
  manifest_version: 3,
  icons: {
    16: "img/logo-16.png",
    32: "img/logo-32.png",
    48: "img/logo-48.png",
    128: "img/logo-128.png",
  },
  action: {
    default_popup: "popup.html",
    default_icon: {
      16: "img/logo-16-inactive.png",
      32: "img/logo-32-inactive.png",
      48: "img/logo-48-inactive.png",
      128: "img/logo-128-inactive.png",
    },
  },
  devtools_page: "devtools.html",
  background: {
    service_worker: "src/background/index.ts",
    type: "module",
  },
  content_scripts: [
    {
      matches: ["http://*/*", "https://*/*"],
      js: ["src/contentScript/index.tsx"],
      all_frames: true,
      run_at: "document_start",
      world: "MAIN",
    },
    {
      matches: ["http://*/*", "https://*/*"],
      js: ["src/contentScript/relay.ts"],
      all_frames: true,
      run_at: "document_start",
      // world: "ISOLATED" is the default
    },
  ],
  content_security_policy: {
    extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
  },
  web_accessible_resources: [
    {
      resources: [
        "img/logo-16.png",
        "img/logo-32.png",
        "img/logo-48.png",
        "img/logo-128.png",
        "offscreen.html",
      ],
      matches: ["<all_urls>"],
    },
  ],
  permissions: ["storage", "offscreen", "scripting", "clipboardWrite"],
  host_permissions: ["<all_urls>"],
});
