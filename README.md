# Web SQLite DevTools · 2.0.1

Inspect SQLite connections already open in a web page. Browse tables, run SQL on the live connection, follow activity and compare read-only copies of database versions in Chrome DevTools.

![The SQLite panel with a database tree and rows in the users table](screenshots/beta-tables.png)

For **web pages**, load the standalone extension below. For **your own MV3 extension**, use the [offscreen SDK](sdk/README.md). The `lazy-chrome-extension-template` already includes `web-sqlite-js-devtools@2.0.1` in its default development build and hot reload workflow. Use `npm run build:release` in the template to create a ZIP without the panel.

## Load the extension

Use Node.js 22.20 or newer and npm. The tests use Node's built-in SQLite module.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run zip
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select `build/`. Alternatively, unzip `dist/web-sqlite-devtools-2.0.1.zip` and load the extracted directory. Disable older copies of the extension during testing. Reload pages that were open before installation.

### Launch Chromium from this checkout

After `npm ci`, run the launcher from the extension directory with Chromium installed.

```sh
./start-chromuim.sh
```

The script builds the extension if needed, loads `build/` in a separate Chromium profile and opens the Playground in practice mode. Pass a URL as the first argument to inspect a different app. If Chromium is already running with that profile, it may reuse the existing process. **Reload the extension** in `chrome://extensions`, then **close and reopen DevTools**. When the page relay is missing, opening the SQLite panel tries to reconnect once without refreshing the page. If the database is still missing, check site access and reload the inspected page. Check **Settings → About** for extension version `2.0.1`.

For live development, start `npm run dev` and load `build-dev/` as an unpacked extension. Keep Vite running for that copy. The launcher and ZIP use the standalone files in `build/`. Disable one copy before enabling the other.

## Try it on the Playground

The [**Open databases** list](screenshots/beta-databases.png) shows each database's creation time, current migration and active file size when available. The size excludes older copies and metadata. A single database opens automatically on first connection.

The list includes open connections in the main page and all accessible frames in the inspected tab. Hover over an iframe's database name to see its source. When names repeat, the panel shows the frame title, a distinct path or a frame number alongside the name. Selecting a connection targets that instance. Same-origin frames can share the underlying file, so edits may be visible in both. If the selected frame closes, choose another connection to continue.

1. On the [Web SQLite Playground](https://web-sqlite-js.wuchuheng.com/#playground), choose **Try it live**. If you see **Replay demo**, you are already in practice mode. In Chrome DevTools, open **SQLite** and select `local-demo`. The header shows **Current migration** (initially `0.0.0`), the **web-sqlite-js** library version and the **SQLite** engine version for the selected connection. **Settings → About** shows the extension version.
2. In **Tables**, choose **users**. Inspect its columns in **Schema** or its definition in **DDL**. Expand several databases in the sidebar and use **Find objects** to search their objects. Press **Ctrl+B** to collapse the sidebar. A narrow panel has database and object pickers at the top.
3. Open **Query** and enter `SELECT id, username, email FROM users ORDER BY id`. Use [**Format**](screenshots/beta-format.png) to indent the selected SQL or the full script. Undo the change with **Ctrl+Z** or **⌘+Z**. Press **Ctrl+Enter** or **⌘+Enter** to run the editor text or the selected SQL. Use **Copy**, **CSV** or **JSON** on a result.
4. Click **Run SQL** on the page to insert Sam. In the panel, open [**Log**](screenshots/beta-log.png) to find the highlighted INSERT. Expand the row to inspect the full SQL and any bound values. Filter by migration version, source, duration or errors. **Open in editor** selects the statement without running it. Review parameters before executing it.
5. Switch the page to **Replay demo**. The closed instance disappears. Select the replacement explicitly before running more SQL. The editor preserves the draft while the panel and document stay open.

**Settings** (**Ctrl+/**) contains **Shortcuts** and **About**. The panel initially follows the DevTools theme. Use the moon or sun button in Settings or the sidebar to switch themes. The panel remembers your choice.

The console runs on the application's connection. **Writes change application data.** The local history keeps up to 50 successful queries per database filename in extension storage. Sites using the same filename can share history. Clear it before sharing a profile. Logs may also include parameter values.

## Control live table updates

**Auto refresh** starts on. Look beside **Refresh rows** at the bottom of **Tables**. Turn it off to hold the current rows. When **Data changed** appears, refresh once or turn the switch back on to catch up. The panel saves your preference locally. **Log** and read-only snapshots work independently.

The panel listens to `db.onChange`. When a commit identifies its tables, writes to another table leave your grid alone. Views, virtual tables and shadow tables can depend on other tables, so they refresh on any commit. The same fallback applies to schema changes, version switches and older libraries that report a commit without table names.

Editing pauses refresh automatically. If a relevant commit arrives, the panel preserves your draft and disables saving. Copy any values you need before you cancel. With auto refresh on, cancelling loads the current rows. With it off, use **Refresh rows**.

**Refresh rows** reloads the current grid. If you leave a changed row, choose **Stay** to keep editing or **Discard changes** to leave.

## Work from the sidebar

**Find objects** stays visible in the expanded sidebar. Type to filter objects in expanded databases. Press Escape to clear the search.

Right-click the current database or choose its **⋯** button to open Query, run a SQL file, copy the database name, export the active database as SQLite3 or SQL or refresh this database. Select another database first to use its database actions.

Each table, view, index and trigger has its own **⋯** button and right-click menu. **View DDL**, **Copy Name** and **Copy DDL** use the loaded catalog without running SQL. A paused catalog may contain an older definition.

- Choose **Open Table** or **Open View** to browse rows. **View Schema** opens the grid with its column details. **Refresh rows** appears for the displayed grid.
- **Copy SELECT** copies a quoted, 50-row preview query without opening the editor.

- For a table or view in the current database, **Open SELECT in Query** appends and selects a 50-row preview statement. Your draft stays in place. Choose **Run SQL** when ready.
- For an ordinary table in the current database, **Export all rows…** saves a snapshot as **XLSX**, **SQL** or **JSON**. It includes every row regardless of grid filters, pagination and the Query preview limit. You can cancel before download.
- **Delete Table…** shows the database, version and table before you confirm. Cancel is selected by default. Deleting removes all rows, indexes and triggers on that table. Other tables with foreign keys pointing to it block deletion. Check dependent views and scripts before confirming.

Choose **SQL** to recreate the table and its rows in a database where that table does not yet exist. The script leaves out separate indexes, triggers and related tables. Use the database's **Export** button for a full SQLite backup. **XLSX** creates an Excel workbook with one sheet and a header row. Large integers and binary values are written as text. For more than 1,048,575 data rows or cells longer than 32,767 characters, choose SQL or JSON. Choose **JSON** when you need to keep large integers and binary data in a typed format.

## Run a local SQL file

In the current database menu or **Query**, choose **Run SQL File…** and select one UTF-8 `.sql` file up to 1 MiB. Review the script, database, frame and migration. **Test on copy** optionally checks the script against a temporary copy. Only the named **Run on** button executes it on the live database.

SQLite follows the transactions in your script. Earlier commits may survive a later error or interruption. Check the database before retrying. Your editor and previous results stay intact. File SQL stays out of Query History and can appear in Log.

## Work with large results

See the [native panel tests and measurements](scripts/e2e/2026-12-28-beta2.md) for the 100,000-row and 10-million-row cases.

**Tables** requests 50 rows at a time by default, up to 500. Larger pages and wide tables mount only the visible region and a small buffer. Choose a column and operator to filter in SQLite. Exact comparisons can use an index. **Contains** searches text and can scan the table. **Refresh** discards the cached total. The tree and object list show up to 100 objects per category at once. Search covers every page.

**Run SQL** executes once on the live connection. The panel shows up to 10,000 rows, 100 per page. With `web-sqlite-js@2.6.0`, an 8 MiB value budget can also truncate a live result. If the result says **Truncated**, copying and downloading include only that partial result. Avoid rerunning a write.

The panel checks the selected connection for cursor and cancellation support. With `web-sqlite-js@2.6.0` in the inspected app, three more controls are available.

- **Stream rows** starts a new read-only snapshot of main for one statement. Scroll while rows arrive. The column order and values stay fixed even if the app changes. **Copy visible** includes the visible rows. CSV and JSON use the complete captured result after the last batch. The panel keeps encoded batches in temporary Blobs. The SQLite worker needs memory for a database copy. A row larger than 2 MiB requires selecting smaller fields.
- **Explain** shows the SQLite query plan for a read-only statement. Look for `SEARCH` and the index name when checking a filter.
- **Stop** asks SQLite to interrupt work. Wait for confirmation. Earlier commits can survive an interruption. Check the result before deciding whether to repeat a write.

**Log** shows all SQL by default. On connections that support log roles, the panel labels automatic reads such as schema checks and row counts with `devTool`. SQL you run in **Query** has no role label, even if the statement is identical. Older connections show all entries without the label.

The buffer retains the latest 500 entries by default. Choose 100, 500, 1,000 or 5,000. **Pause** freezes the visible entries while the buffer continues to receive events. **Export JSON** saves matching entries in display order, including `message.role` when present. Binary bindings above 1 KiB show their byte count. Treat logs and exports as sensitive.

## Review a change

In **Tables**, inspect indexes, constraints, triggers and foreign keys under **Schema**. Choose **Add row** or edit a value, then review the generated SQL and parameters before applying the change. Deleting also requires confirmation. A changed row or schema requires a new review. An ordinary table without a primary key supports inserts only. Views and rows with omitted BLOBs are read-only. The panel limits binary data to 4 MiB per page and 64 KiB per cell. Use **Export** to keep the original bytes.

In **Migrations → Compare schema**, choose two versions to compare their stored DDL. Added, removed and changed objects include tables, indexes, triggers and views. Renames appear as a removal and an addition. Formatting changes can affect the comparison. The current migration and application data stay unchanged.

## Which library version does the page need?

The inspected app supplies the connection. These examples use [`web-sqlite-js@2.6.0`](https://www.npmjs.com/package/web-sqlite-js/v/2.6.0). In your web app, install the library, rebuild and reload the page.

```sh
npm install web-sqlite-js
```

Serve the app in a secure, cross-origin isolated context. Open a database with `openDB` and leave it open while inspecting the page. The standalone extension discovers open connections in accessible HTTP(S) frames. The panel header shows the selected connection's library version when available. Installing DevTools leaves your app's dependencies unchanged.

| Feature                                                         | 2.3.1                  | 2.4.0-beta.1  | 2.6.0                |
| --------------------------------------------------------------- | ---------------------- | ------------- | -------------------- |
| Discover open databases and watch connections close             | Yes                    | Yes           | Yes                  |
| Browse objects, run SQL, export results and follow logs         | Yes                    | Yes           | Yes                  |
| Refresh data after app writes                                   | Manual                 | After commit  | After commit         |
| Duplicate column names, empty result headers and write metadata | Limited by object rows | Preserved     | Preserved            |
| Version history, development releases and isolated seed preview | Unavailable            | Available     | Available            |
| Stream rows, Explain and Stop                                   | Unavailable            | Unavailable   | Available            |
| Header **Export** → **SQLite3**                                               | Physical file          | Physical file | Independent snapshot |

The standalone extension built from this checkout uses `web-sqlite-js@2.6.0` for its own offscreen log database. The published SDK `web-sqlite-js-devtools@2.0.1` uses its host's connection. On older connections, its migration tools may still suggest installing `2.4.0-beta.1`. Use the current library in a test copy of your app and [check the storage layout](#inspect-and-download-files) before upgrading.

![The SQL console displays a large integer, binary data, NULL and duplicate column names](screenshots/beta-console.png)

## Inspect and test migrations

For a working example, open the [automatic demo](https://web-sqlite-js.wuchuheng.com/#playground), choose **Pause** and select `local-playback`. In **Migrations**, select `1.0.0` to see how the app created and seeded the users table. A fresh practice database (`local-demo`) uses regular statements on `0.0.0` and starts with no migrations.

In **Migrations**, choose a version in the history. The **Current** marker stays on the version used by the app. **Created** shows when this browser recorded the selected version. Hover for the exact UTC timestamp. View and copy the recorded migration and optional seed in **SQL**, or switch to [**Config**](screenshots/beta-config.png) for the highlighted `ReleaseConfig` JSON. **Preview data** opens that version's file for read-only inspection.

The panel reads creation times from a read-only snapshot of the metadata file. The initial row gives the database creation time. A dash means the timestamp is missing or the snapshot is unavailable, including when the metadata file exceeds 32 MiB.

![The app uses 1.1.0 while the panel shows migration and seed SQL for 1.0.0](screenshots/beta-migrations.png)

For changes, use the **Development tools** wrench in **Migrations**. These actions use the app's current version even when you are inspecting an older one.

- **New version** creates a persistent development copy. Enter a higher version, migration SQL and an optional seed. Choose **Review changes**, then **Create and switch**. The app starts using the new copy and reopens it after a reload.
- **Seed preview** runs only the supplied SQL on a disposable copy of the current database. Choose **Preview seed** to test it. The copy is discarded, even after an explicit commit. A pending migration draft is skipped.
- **Roll back** appears when the current version is a development copy. Choose a target, **Review rollback**, then **Confirm rollback**. This permanently deletes newer development copies and their data. Return to the latest formal release before adding a migration to the app's `releases` list.

## Inspect and download files

**OPFS** shows the selected database's directory in its own frame. **Current** marks the active file. **System** marks the metadata file that stores version history and locks. Click a filename or press **Enter** on it to preview the file. Use the left and right arrows on folders to collapse and expand them.

An explicit SQLite preview copies one file in bounded chunks. Files above 32 MiB use random reads from the captured Blob. The full copy still takes time and browser storage. Browse **Tables**, run a SELECT in **Query** and inspect this preview's queries in **Log**. Close and reopen the preview to read a newer copy. Queries stop at 1,000 rows or 8 MiB. For a large binary value, select its length or download the original file. Text and image previews have separate limits.

Choose **Export** in the header or **⋯ → Export Database…** on the current database. Both use the active main database even while you browse an older migration.

- **SQLite3** saves `<name>-<version>.sqlite3`. It uses the library's independent `db.export()` snapshot when available. Choose this format for a full backup.
- **SQL** converts one `db.export()` snapshot to `<name>-<version>.sql`. Run it in an empty SQLite database to recreate tables, rows, indexes, views and triggers. For scripts over the panel's 1 MiB limit, use the SQLite CLI. Choose SQLite3 if the library lacks snapshot export or a virtual table needs a physical backup, including external-content and contentless FTS tables.

The download button beside an OPFS entry saves the physical file under its original name. **Pause writes for physical file downloads**, including header exports on older libraries without `db.export()`. Save metadata and historical versions separately if you need them.

In application code, `web-sqlite-js@2.6.0` offers two ways to save the active main database. Call either method after the transaction finishes.

- `const file = await db.export()` returns a standalone `File` for your code to read, stream or store.
- Call `await db.download()` from a click handler to request a snapshot download. The promise resolves after dispatch. The browser controls the eventual save and may block the request.

Both methods accept an optional `{ signal }` for cancellation during capture. Neither requires DevTools.

**Upgrading from the old flat layout** (2.3.1 or 2.4.0-beta.0) requires a backup. Version 2.4.0-beta.1 introduced the nested layout used by 2.6.0. The app opens a separate directory and may start with an empty database. Neither the library nor DevTools automatically migrates the old files.

On the Playground, open **OPFS** after choosing **Try it live**. You should see the following files in a fresh profile.

```text
local-demo/
├── metadata.sqlite3
└── versions/
    └── 0.0.0.sqlite3
```

The initial version `0.0.0` is reserved. A development copy named `0.0.1` adds `versions/0.0.1.dev.sqlite3`. Formal versions use `versions/<version>.sqlite3`. DevTools also recognizes the older `<name>.sqlite3/` layout used by `2.3.1` and `2.4.0-beta.0`, with `release.sqlite3` and data files such as `default.sqlite3` in the same directory.

The Playground uses `local-playback` for automatic playback and `local-demo` for manual practice. After a page reload, select the new connection before running SQL.

If the extension worker stops, the panel reconnects and checks the page's in-memory list of open databases. When the same document and database instance return unchanged, the panel keeps your Log view without running SQL. If the page reports missed changes, the usual refresh rules apply. Log events emitted during a disconnect may be missing.

![OPFS shows the current data file and system metadata in the selected database directory](screenshots/beta-opfs.png)

![A read-only preview of a SQLite file opens over the database tree](screenshots/beta-preview.png)

Choose **Tables → release → DDL** in the `metadata.sqlite3` preview to inspect the original table definition. Both the live panel and the preview highlight SQLite keywords, data types, literals and comments in [light](screenshots/beta-ddl.png) and [dark](screenshots/beta-ddl-dark.png) themes.

## Publish the offscreen SDK

Run `npm run pack:sdk` to inspect the tarball locally. Run `npm run package:publish` to lint, test, typecheck, build and publish only `web-sqlite-js-devtools` from `sdk/`. The npm version comes from `sdk/package.json`. The standalone extension uses the separate `npm run zip` workflow.

## Implementation notes

Run `npx playwright install chromium` once after `npm ci`, then `npm run test:e2e` to exercise the production extension in a fresh Chromium profile. See the [100,000-row test report, controls and reproduction steps](scripts/e2e/README.md).

See the [discovery charter](agent-docs/01-discovery/04-database-discovery-charter.md) and [beta design and acceptance checks](agent-docs/01-discovery/05-devtools-beta.md). The unpacked extension requests access to pages so it can read page-owned connections in each frame. Use it in a development profile on trusted applications.

## License

Web SQLite DevTools uses [MIT + NO CLAUDE (MITNC-1.0)](https://github.com/wuchuheng/web-sqlite-js-devtools/blob/main/LICENSE). Third-party dependencies retain their own licenses.
