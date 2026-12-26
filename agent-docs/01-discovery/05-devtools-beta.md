# DevTools 2.0 beta design and acceptance checks

## Interaction

Keep a single tree for databases and SQLite objects. The first single connection can open automatically. A disconnected or closed target must never be replaced implicitly. Below 740 px, display compact selectors. Use the Web SQLite documentation logo and paper palette in both panel and popup. The page and extension share the light background `#f7f4ec`, green `#186044`, dark background `#1c211f` and dark accent `#9eddb2`.

## Data flow

The MAIN observer reconciles the page snapshot and follows each instance's logs and optional change notifications. The isolated relay validates event shape. Chrome supplies the document, frame and tab identity. Only the current document and instance can deliver a result or invalidate the active explorer. Remove both subscriptions on close. There is no heartbeat or periodic refresh.

Console execution uses the [library's inspection contract](https://github.com/wuchuheng/web-sqlite-js/blob/main/specs/DEVTOOLS_BETA.md). Older pages run a single query call and invalidate the explorer once after success. Never retry a console command as a write or wrap it in a count query. Only generated table reads use count and pagination. Quote identifiers, bind filter text and preserve the SQL value types at the Chrome serialization boundary.

The result grid displays 100 rows per page from at most 10,000 returned rows. A truncated export contains only those rows. JSON uses ordered columns and positional rows. It tags large integers with `$integer` and hexadecimal BLOBs with `$blob`. Spreadsheet exports protect formula-like text. The monitor keeps the latest 500 events for the selected connection. Pausing freezes the view, and clearing removes buffered events.

## Browser verification

Run the automated checks in the [README](../../README.md). Extract the ZIP into a fresh Chromium profile and check the following.

1. Use the native SQLite panel on the stable Playground. Insert a practice row on the page, read it in Tables and Query, inspect its log and execute an INSERT with RETURNING. Read the row back once. Close the connection and reselect the same name. Check the disabled command and restored draft.
2. In a test app on the library beta, commit two changes together. The visible table should update. Check that a rolled-back delete and an idle view do not issue more reads.
3. Inspect a Unicode table name, an index, a trigger and a view. Try filtering, sorting, copying, paging, Schema and DDL. Verify the narrow selectors and both themes.
4. Run an empty SELECT, duplicate aliases, a large integer, a BLOB and a missing table. Inspect both downloads. Send a write from the monitor to Query and verify its row count stays unchanged until explicit execution.
5. Preview a destructive script on a disposable copy. Check that the original row count is unchanged. Create a development version, inspect its history, then confirm rollback and verify the original data.
6. In OPFS, preview a text file and a small image and verify a file download. On navigation, invalidate any target from the old document.
