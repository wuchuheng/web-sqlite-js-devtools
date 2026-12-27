# DevTools 2.0.0-beta.2 design and acceptance checks

## Interaction

Use one sidebar tree for databases and SQLite objects. Allow multiple databases to stay expanded without switching the live connection. The first single connection can open automatically. A disconnected or closed target must never be replaced implicitly. At 740 px or narrower, display compact selectors. Start with the DevTools theme and persist the user's light or dark choice. **Settings** offers a theme toggle, **Shortcuts** and **About**.

The panel has five tabs, **Tables**, **Query**, **Log**, **Migrations** and **OPFS**. The header identifies the selected connection and current migration. **Export** downloads the live database file. The footer reports the page's library and SQLite versions when available. **Settings → About** reports the extension version.

**Migrations** starts with the history. Distinguish the inspected entry from the **Current** entry. Exclude the initial version from the migration count. Preserve the original SQL in the **SQL** and **Config** views and omit an absent seed from `ReleaseConfig`. The **Development tools** dialog contains **New version**, **Seed preview** and, for an active development copy, **Roll back**. Require a review before switching versions and pass the reviewed version to the library for validation.

**OPFS** follows the selected connection. Resolve the main file using `pragma_database_list`, then bind file operations to that directory and Chrome document. Show the **Current** file first within its folder and mark version metadata **System**. A missing path must never expose the origin root. Protect SQLite files, their journals and folders from deletion.

The Playground uses `web-sqlite-js@2.4.0-beta.1`. In practice mode, `local-demo/versions/0.0.0.sqlite3` holds the initial data and `local-demo/metadata.sqlite3` holds version records. Keep older flat directories readable for 2.3.1 and 2.4.0-beta.0. Never migrate a page's files or infer a sibling directory from a display label.

**Preview data** and the OPFS file browser open SQLite files up to **32 MiB** in a read-only worker. Each snapshot has its own **Tables**, **Query** and **Log**. Closing the dialog discards the snapshot and its queries. Larger files remain downloadable. Pause writes before downloading because concurrent writes can leave a file incomplete.

## Data flow

The MAIN observer reconciles the page snapshot and follows each instance's logs and optional change notifications. The isolated relay validates event shape. Chrome supplies the document, frame and tab identity. Only the current document and instance can deliver a result or invalidate the active explorer. Remove both subscriptions on close. If a connected panel loses its worker Port, subscribe again on disconnect. Stop if the new Port fails before delivering a connected snapshot. If only the relay disappears, recheck on focus or pageshow. There is no heartbeat or periodic refresh.

Console execution uses the [library's inspection contract](https://github.com/wuchuheng/web-sqlite-js/blob/main/specs/DEVTOOLS_BETA.md). Older pages run a single query call and invalidate the explorer once after success. Never retry a console command as a write or wrap it in a count query. Only generated table reads use count and pagination. Quote identifiers, bind filter text and preserve the SQL value types at the Chrome serialization boundary.

The result grid displays 100 rows per page from at most 10,000 returned rows. A truncated export contains only those rows. JSON uses ordered columns and positional rows. It tags large integers with `$integer` and hexadecimal BLOBs with `$blob`. Spreadsheet exports protect formula-like text. The monitor keeps the latest 500 events for the selected connection. When the page exposes its current migration, label new events with the observed version, record changes in version and allow filtering by version. Pausing freezes the view, and clearing removes buffered events.

## Browser verification

Run the automated checks in the [README](../../README.md). Load the extracted ZIP in a fresh Chromium profile or run `./start-chromuim.sh` from the extension checkout. If Chromium reuses an existing process for the profile, reload the extension in `chrome://extensions`, then close and reopen DevTools. Opening **SQLite** tries to restore a missing page connection once. If the connection is still missing, check site access and reload the inspected page.

1. Open **SQLite** and select `local-demo` in Playground practice mode. Verify **Settings → About** reports `2.0.0-beta.2`, the footer reports `web-sqlite-js 2.4.0-beta.1` and a fresh database starts at `0.0.0`. Check **Shortcuts**, toggle the theme, reopen the panel and check the saved theme.
2. Insert a practice row on the page. Read it in Tables and Query, inspect its log and execute an INSERT with RETURNING. Read the row back once. Commit two changes together in a test app. Verify that the visible table updates and that a rolled-back delete and an idle view do not trigger more reads.
3. Inspect a Unicode table name, an index, a trigger and a view. Try filtering, sorting, copying, paging, Schema and DDL. Expand two databases, search their objects, collapse and expand the sidebar and verify both narrow selectors. Check reduced motion.
4. Run an empty SELECT, duplicate aliases, a large integer, a BLOB and a missing table. Inspect CSV and JSON downloads. Send a write from **Log** to **Query** and verify its row count stays unchanged until explicit execution.
5. On a fresh test database, open **Migrations** and verify zero migrations. Under **Development tools → Seed preview**, try a DELETE and check that the live row count stays unchanged. In **New version**, enter `0.0.1`, a migration and a seed. Review, cancel, then confirm. Check the log's version filter, reload the page and reselect the database. The development copy must still be active.
6. Inspect an older version. Check that **Current** remains on the live entry. Copy SQL and Config, including a migration with no seed. Use **Preview data** to open the older file, inspect a table and run a SELECT. Verify a write is rejected, the preview log contains only preview queries and closing the dialog leaves the app and its log independent.
7. Pause writes. Check that **Export** saves the active database and **Download** beside the development file preserves its original filename. Under **Development tools → Roll back**, review the affected copies and confirm rollback to `0.0.0`. Verify the original data and removal of the newer development files.
8. Put distinct test files inside same-name database directories in separate origins. In **OPFS**, verify that only the selected frame's files appear. Preview text and an image, check folder arrows and Enter, and verify that database files have no delete control. A valid 32 MiB SQLite file should open. A larger one should offer download instead.
9. On a 2.3.1 page, check the upgrade instructions under **Migrations**. Verify Tables, Query and flat-layout OPFS still work. Stop the extension worker and verify automatic recovery of the same connection. Close and reopen the same name. Confirm the old command is disabled and the draft survives explicit reselection in that document. Reload the page and confirm a new instance requires explicit selection.
