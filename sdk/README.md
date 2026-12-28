# Web SQLite DevTools for extension developers

Inspect an MV3 extension's **own offscreen document** with the SQLite panel in Chrome DevTools. The [published SDK](https://www.npmjs.com/package/web-sqlite-js-devtools/v/2.0.1) is `web-sqlite-js-devtools@2.0.1`. The host supplies the database connection. These examples use `web-sqlite-js@2.6.0`. For regular HTTP(S) pages, use the [standalone extension](https://github.com/wuchuheng/web-sqlite-js-devtools#load-the-extension).

## Start with the template

The `lazy-chrome-extension-template` includes the SDK by default. Run `pnpm install --frozen-lockfile` in the template checkout, then choose a workflow.

| Command                 | Output                                               |
| ----------------------- | ---------------------------------------------------- |
| `npm run build`         | A development build in `dist/` with the SQLite panel |
| `npm run dev`           | The template's hot reload workflow with the panel    |
| `npm run build:release` | A release ZIP without the panel                      |

For the default build, enable **Developer mode** at `chrome://extensions` and load `dist/` unpacked. Open the extension's details, inspect `src/offscreen/index.html` and choose **SQLite**. Select **db → logs**. The header shows the host library version and migration `0.0.1`. Reopen the offscreen inspector after reloading the extension.

## Add the SDK to an existing extension

In a Vite + CRXJS extension that already opens a Web SQLite database in an offscreen document, install the SDK as a development dependency.

```sh
npm install -D web-sqlite-js-devtools
```

To add the runtime library to a new project, run `npm install web-sqlite-js`. Add the plugin after CRXJS. Use the emitted offscreen HTML path relative to the extension root.

```ts
import { crx } from "@crxjs/vite-plugin";
import { defineConfig } from "vite";
import { webSqliteDevTools } from "web-sqlite-js-devtools/vite";
import manifest from "./manifest.config";

export default defineConfig({
  plugins: [
    crx({ manifest }),
    webSqliteDevTools({ offscreen: "src/offscreen/index.html" }),
  ],
});
```

Run `npx vite build --mode development --outDir dist-debug`. Load `dist-debug/` unpacked and let the app open its database. In `chrome://extensions`, open the extension details, inspect the configured offscreen document and click **SQLite**. No change to an existing `openDB` call or service worker is needed.

The plugin runs only during `vite build --mode development`. The template supplies additional hot reload integration. A plain Vite development server skips the build hook.

## Check the host connection

The panel detects features on the open connection. With `web-sqlite-js@2.6.0` you can stream a read-only result, inspect a query plan, stop work and review migrations. The published SDK may show an older `2.4.0-beta.1` installation hint for missing migration tools. Back up databases in the older flat storage layout before upgrading the host library.

**Export** uses `db.export()` when available and downloads the active main database. In host code, `await db.export()` returns an independent `File`. With 2.6.0, `await db.download()` requests a browser download and resolves after dispatch. The browser controls the final save. Run either call outside transaction callbacks. Pause writes for direct OPFS file downloads and when exporting from a library without `db.export()`.

## Boundaries and acceptance

- The host owns the DevTools page. A build plugin registers the panel and includes a local module in the configured offscreen HTML. An import in the database code alone cannot register a DevTools page.
- Registration checks the inspected URL and skips browser tabs. The panel connects through an internal Chrome runtime Port. Only the packaged panel may invoke the bundled operations. Requests use the current document and connection identities. SQL runs on the app's existing connection and can change the app's data.
- Discovery takes an initial snapshot and listens for changes. Disconnecting releases subscriptions. No polling, external messaging, new host permissions or remote scripts.
- Only development builds include this code. Keep separate clean output directories and distribute only the production build. Never include the debug directory in the release archive.
- Verify the native inspector against an actual offscreen database, including a write visible to the host and an app write visible in the panel. Check ordinary web pages with and without the standalone extension. Compare the production output with the original build.

## Verify the template build

After `npm run build` in the template, keep `dist/` beside its installed `node_modules/`. The test checks the library version in both the offscreen connection and panel header against the template's installed `web-sqlite-js`. In the DevTools repository, run the following with the absolute path of that debug build.

```sh
npm ci
npm run test:e2e:sdk -- /path/to/lazy-chrome-extension-template/dist
npm run build
SECOND_DB=1 npm run test:e2e:sdk -- /path/to/lazy-chrome-extension-template/dist ./build
```

The first test uses the original unpacked build in a fresh Chromium profile. It opens the native inspector through the extension details page. The second loads the standalone extension alongside a disposable copy of the host. Only that copy gains an extra copy of the host's installed library to open and close a second database. Set `EVIDENCE` to a writable directory to keep screenshots. For Snap Chromium, use a path reachable by the browser. Set `CHROMIUM=playwright` to use Playwright's Chromium.

The SDK keeps query history in panel memory and discards it when the panel closes. Debug builds can read logs and make live writes. Use a test profile.
