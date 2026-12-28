# Web SQLite DevTools discovery charter and build plan

**Status** — Implemented and tested locally on 2026-12-26 and 2026-12-27 in the extension worktree based on `bc2bd7c`. The local package reports version `1.0.1`.

**Goal** — Open a database in an application and see it appear in DevTools without refreshing. Close it and see it disappear. The connection a developer selects must be the one that receives queries and produces logs.

This repository owns observation, Chrome messaging and the inspection UI. The page API is defined in `web-sqlite-v2/specs/DATABASE_DISCOVERY_CHARTER.md`. Developers and the extension use the same entry point.

## Discovery contract

Three listeners on each document's `window` cover all databases in that document. Each read of `window.sqlite` gives a read-only snapshot. Only open database names appear in `Object.keys(window.sqlite)`. Use `window.sqlite[dbName]` to access the live instance for inspection and `db.onLog()`.

| Event on `window`   | Event type and payload                          | State visible during the callback                                 |
| ------------------- | ----------------------------------------------- | ----------------------------------------------------------------- |
| `web-sqlite:ready`  | Plain `Event` without a payload                 | The collection is readable, even if empty. Fires once per window. |
| `web-sqlite:opened` | `CustomEvent` with `detail: { dbName: string }` | The named instance is available after a successful open.          |
| `web-sqlite:closed` | `CustomEvent` with `detail: { dbName: string }` | The named instance has been removed after a successful close.     |

The event type identifies the transition. Treat page events as signals to read the current snapshot. Never execute commands from event payloads.

### Attach in either load order

The [MAIN world observer](../../src/shared/web-sqlite/monitor.ts) installs all three listeners before its first read. This example shows the new API only. The caller supplies the reconciliation function and retains the returned cleanup function.

```js
function observeDatabases(reconcile) {
  function sync() {
    const snapshot = window.sqlite;
    if (snapshot === undefined) return;
    reconcile(Object.entries(snapshot));
  }

  window.addEventListener("web-sqlite:ready", sync);
  window.addEventListener("web-sqlite:opened", sync);
  window.addEventListener("web-sqlite:closed", sync);
  sync();

  return () => {
    window.removeEventListener("web-sqlite:ready", sync);
    window.removeEventListener("web-sqlite:opened", sync);
    window.removeEventListener("web-sqlite:closed", sync);
  };
}
```

- If the library loads later, wait for `web-sqlite:ready`. If it already loaded, the initial read discovers every open connection without replaying events. Validate compatibility before treating a page global as the library.
- With `openDB("users")` and `openDB("orders.sqlite3")`, show `users` and `orders`. On `web-sqlite:closed` for `users`, the entry is already gone. Use the previous observation to unsubscribe its logs. Leave `orders` and its subscription intact.
- Compare instance references in the page. On a same-name reopen, replace the previous subscription. Repeated synchronization of an unchanged snapshot must be harmless. The last close returns the page to ready and empty.
- Send a fresh snapshot when a relay or panel attaches late. On teardown, remove all three listeners and release all log subscriptions. Opening DevTools must never open a second database connection.

No Proxy, property interception, heartbeat, timed retries or periodic database scans. This replaces the discovery and reconnection rules in [ADR-0006](../04-adr/0006-auto-reconnect-strategy.md), [FR-041](02-requirements.md) and the older F-017/F-018 discovery flow for this work.

## Chrome connection lifecycle

- Keep instances in MAIN. The [isolated relay](../../src/contentScript/relay.ts) validates messages and uses a Chrome Port for live updates. Send serializable summaries and requested results. Keep database objects, functions and internal Maps in the page.
- The [background worker](../../src/background/discovery.ts) associates each source with the Chrome sender's tab, frame and document. Aggregate per document. An empty iframe must never clear another frame's databases.
- Give each observed instance a local identity scoped to its document. Carry that identity through selection, logs, requests and results. The [execution bridge](../../src/devtools/bridge/inspectedWindow.ts) must target that document and verify the instance before execution. Discard stale replies. Never fall back to a top-level database of the same name.
- On navigation, frame removal or [Port disconnect](https://developer.chrome.com/docs/extensions/develop/concepts/messaging#port-lifetime), invalidate only the affected session. Disable its commands and release its subscriptions. Losing contact provides no proof that the database closed. Never call `db.close()` or synthesize `web-sqlite:closed` on detach.
- On a new document, restored page (`pageshow`), relay reconnection or panel attachment, restore observation and request a fresh snapshot. If a live relay loses its Port, reconnect on the next page event or explicit snapshot request. On panel attachment, reach existing relays even if the worker has no cached sessions. Rebuild state lost during [service worker suspension](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) from live documents. No keepalive traffic.

## What the developer sees

The icon, popup, sidebar and opened database list derive from the same per-tab state. A tab is active if any attached document has an open database. The panel distinguishes these conditions for the selected document.

| Condition                | UI behavior                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Library absent           | Wait for initialization without showing a failure.                                                                            |
| Ready, empty             | Show “No open databases”.                                                                                                     |
| Connected                | Show the available databases and distinguish frames when necessary.                                                           |
| Selected instance closed | Remove it from the list, disable execution and preserve the SQL draft. Require selection of the replacement before executing. |
| Document detached        | Mark the previous target unavailable while awaiting a new connection.                                                         |
| Inspection failed        | Explain the access or protocol error. Never show a failed read as an empty list.                                              |

## Compatibility

Prefer the new API when both exist. Use the exact public key for display, events and lookup. Never strip a second suffix or decode a route parameter twice. On legacy-only pages, keep the original key for lookup in `window.__web_sqlite.databases["users.sqlite3"].db` and remove one terminal `.sqlite3` for display. Preserve existing history keys. Subscribe through `onDatabaseChange` when available and retain its unsubscribe function. A late legacy import lacks the ready signal, so discovery may require reopening the panel. Detach legacy subscriptions when switching to the new API.

Ignore an unrelated `window.sqlite` global and fall back to a valid legacy interface. For the exceptional input `.sqlite3`, identify the selection by its instance, display the original filename and retain the empty public lookup key.

## Implementation

1. **Observe the page.** Update [global types](../../src/types/global.ts) and replace the property setter in [monitor.ts](../../src/shared/web-sqlite/monitor.ts). Validate the snapshot, reconcile exact instance references and test both load orders with repeated setup and cleanup.
2. **Track each document.** Define serializable messages in [messages.ts](../../src/shared/messages.ts). Connect the isolated relay to the worker, implement snapshot requests and invalidate stale sessions. Make [icon state](../../src/background/iconState/index.ts) and the [popup](../../src/popup/Popup.tsx) consume the same per-tab result.
3. **Bind inspection to the selection.** Update the execution bridge, [database operations](../../src/devtools/services/databaseService.ts) and [log stream](../../src/devtools/hooks/useLogStreaming.ts) together. Reject mismatched targets before executing. Keep legacy metadata access isolated from discovery.
4. **Share panel state.** The [database provider](../../src/devtools/contexts/DatabaseRefreshContext.tsx) replaces heartbeat checks and tab ID polling. Feed the [sidebar](../../src/devtools/components/Sidebar/DatabaseList.tsx) and [opened database view](../../src/devtools/components/OpenedDBList/OpenedDBList.tsx) from one subscription. Test selection loss with a pending query and a saved draft.

Query editor redesign, SQL history migration, release workflows and OPFS features are separate work.

## Build and load for review

Run the following [package scripts](../../package.json) from the extension root with dependencies installed.

```sh
npm run typecheck
npm run lint
npm run test:discovery
npm run zip
```

For a local build without a ZIP, use `npm run build`. Both commands run `tsc && vite build`. [Vite](../../vite.config.ts) clears and writes `build/`. Check `build/manifest.json` for both content scripts and their frame settings. In `chrome://extensions`, enable Developer mode, choose **Load unpacked** and select `build/`. Reload the extension and the test page after each rebuild. Use a page running the companion library revision under review. The [ZIP task](../../src/zip.js) preserves binary assets in the archive under `dist/`. Unpack it and compare with `build/`, excluding the internal `.vite/` directory.

## Local verification

Tested with Node 22.20.0, npm 10.9.3 and Chromium 143.0.7499.4. Typecheck, ESLint, all three discovery tests and the ZIP build passed. The extracted ZIP matched the build byte for byte, excluding `.vite/`. These results apply to local worktrees.

| Input          | Identification                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Extension      | `web-sqlite-devtools-1.0.1.zip` from the worktree based on `bc2bd7c`, SHA-256 `e362b9b767c8733af9b539123db5ae9f88ad55ec77423fe4597929eb4ead02bc` |
| Library        | `web-sqlite-js-2.3.1.tgz` from the worktree based on `302b098`, SHA-256 `83fbd908e539543d824eba455f8de7b1342d75fc8295d76f36dded2917c1849a`       |
| Legacy library | Previously built local JS bundle, SHA-256 `a8c3865d9aa30152944c2eb8ad29329ee430edd3ee1432f7c418fea201abde0b`                                     |

### Browser checks

The native SQLite DevTools panel ran with the unpacked ZIP and the packaged library. Additional frame, navigation and compatibility checks loaded the same panel in an extension tab with the inspected tab ID supplied by the test. These checks used real Chrome messaging, MAIN scripts, SQLite workers and OPFS.

- [x] Attach before dynamic import and after two databases open. Verify active and inactive icon requests, sidebar and panel entries, plus a popup count matching seven live connections.
- [x] Open `users` and `orders.sqlite3` and close them in order. The events carried only the expected short names. The observer saw one ready event, two opens, two closes and an empty final list. The second connection remained queryable after the first closed.
- [x] Select and inspect `foo.sqlite3`, `foo.sqlite3.sqlite3`, `__proto__`, `.sqlite3`, `a%20b` and `a b`. Each displayed its own marker table.
- [x] Count zero `web-sqlite-devtools:inspect` requests during 36.5 idle seconds. Open a database afterward and see the list update.
- [x] Simulate a failed worker close and retain the original connection. Then close successfully, reopen the same name, verify the old selection is unavailable and recover the SQL draft on explicit selection. Inspect a live SQL log in the native panel.
- [x] Read distinct marker rows from same-named databases in the main frame and a separate-origin iframe. Remove the iframe and retain the main frame's entry.
- [x] Disconnect the relay Port without a close event, reattach the panel and query the live database. Reload the page, restore from BFCache with an open connection, and force-stop the service worker. A later open rebuilt the full list.
- [x] Reattach the panel after a late legacy import and inspect a table. With both APIs present, observe one entry per connection. The previous extension at `bc2bd7c` also listed both suffixed names and inspected the users database on the new library.

[Observer checks](../../scripts/check-discovery.ts) cover subscription cleanup and legacy handoff. [Selection checks](../../scripts/panel-selection.test.ts) and [service tests](../../src/devtools/services/databaseService.test.ts) verify stale replies, log routing and command rejection for the old instance.

The browser run covered reload, back and forward navigation, including a successful query on the restored connection. Browser shutdown during a write was outside this run. The Query tab's existing result placeholder and export UI remain outside this discovery change.

## Database list motion

The sidebar tree and the Open databases chooser use the same short motion. Expand the space for a new instance while fading in with a small horizontal offset. On close, fade the entry and its expanded tree away together while closing the gap. Keep surviving rows keyed by document and instance so focus, expansion and selection survive changes elsewhere. Use the same spacing, colors and timing range as sidebar expansion.

### Review and acceptance

Discovery, counts, routing and the native compact selector must reflect the live list immediately. Keep a departing row only for presentation. Make it inert, remove it from the accessibility tree and disable new inspection requests. Never reuse an exiting row for a same-name replacement. Keep the last exit visible through the transition to the empty state. Honor reduced motion and clean up even when an animation is canceled. Check both lists in the native panel, including a selected sibling, rapid changes and the last close.
