# Web SQLite DevTools · 2.0.0-beta.1

Inspect the SQLite connections already open in a web page. Browse tables and schema, run SQL, follow live activity and test development releases in a Chrome DevTools panel.

![The SQLite panel with a database tree and rows in the users table](screenshots/beta-tables.png)

## Load the extension

Use Node.js 22.20 or newer and npm. The tests use Node's built-in SQLite module.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run zip
```

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select `build/`. Alternatively, unzip `dist/web-sqlite-devtools-2.0.0-beta.1.zip` and load the extracted directory. Disable older copies of the extension during testing. Reload pages that were open before installation.

## Try it on the Playground

1. On the [Web SQLite Playground](https://web-sqlite-js.wuchuheng.com/#playground), choose **Try it live**. Open Chrome DevTools and choose **SQLite**. Select `local-demo` if prompted. **About** shows the page's `web-sqlite-js` version, `2.4.0-beta.1`. A fresh database starts at version `0.0.0`.
2. Open **Tables** and choose **users**. Select **Schema** for columns or **DDL** for the definition. Use **Ctrl+B** to collapse or expand the sidebar. In a narrow panel, use the two pickers at the top to change the database or object.
3. Open **Query**. Enter `SELECT id, username, email FROM users ORDER BY id`. Run with Ctrl+Enter or ⌘+Enter. Select part of a script to run just that SQL. Use **Copy**, **CSV** or **JSON** on a result.
4. Click **Run SQL** on the page to insert Sam. Open **Log** in DevTools to find the INSERT. **Open in editor** selects the statement without running it. Review parameters before executing it.
5. Switch the homepage to **Replay demo**. The closed instance disappears. Select its replacement explicitly before running more SQL. The editor preserves the draft while the panel and document stay open.

The console runs on the application's connection. **Writes change application data.** The local history keeps up to 50 successful queries per database filename in extension storage. Sites using the same filename can share history. Clear it before sharing a profile. Logs may also include parameter values.

## Which library version does the page need?

| Feature                                                         | 2.3.1                  | 2.4.0-beta.1 Playground |
| --------------------------------------------------------------- | ---------------------- | ----------------------- |
| Discover open databases and watch connections close             | Yes                    | Yes                     |
| Inspect tables, views, indexes and triggers                     | Yes                    | Yes                     |
| Run SQL, export results and follow logs                         | Yes                    | Yes                     |
| Refresh data after app writes                                   | Manual                 | Automatic after commit  |
| Duplicate column names, empty result headers and write metadata | Limited by object rows | Preserved               |
| Version history, development releases and isolated seed preview | Unavailable            | Available               |

The inspected app supplies the connection. The extension bundles `web-sqlite-js@2.4.0-beta.1` for its own offscreen log database. Installing the extension does not change your app's library. To test all features, install the [published package](https://www.npmjs.com/package/web-sqlite-js/v/2.4.0-beta.1) with `npm install --save-exact web-sqlite-js@2.4.0-beta.1` in a cross-origin isolated test app. Rebuild the app and reload the page.

![The beta SQL console displays a large integer, binary data, NULL and duplicate column names](screenshots/beta-console.png)

## Version testing

- **About** reports the active database version, library, SQLite runtime and file path when the library provides them.
- **Migration** creates a persistent **dev** copy, applies the migration and optional seed SQL, and switches the app to that copy. A **release** is a formal version configured by the app. Rollback permanently removes newer dev copies. Return to the latest release before shipping a new migration.
- **Seed** tries SQL on a temporary in-memory copy of the active database. It skips any pending migration draft and discards the copy after each run, even after an explicit commit.
- **OPFS** shows the selected database’s directory in its own frame. **Current data** marks the open file. **Version history** marks the migration records and locks. SQLite files and the active version directory are protected from deletion. You can preview text and images and download individual files. A download during a write may be incomplete.

**Storage changed in `web-sqlite-js@2.4.0-beta.1`.** Back up data before upgrading. The app opens a separate directory and may start with an empty database. Neither the library nor DevTools automatically migrates existing data.

On the Playground, open **OPFS** after choosing **Try it live**. You should see the following files in a fresh profile.

```text
local-demo/
├── metadata.sqlite3
└── versions/
    └── 0.0.0.sqlite3
```

The initial version `0.0.0` is reserved. A development copy named `0.0.1` adds `versions/0.0.1.dev.sqlite3`. Formal versions use `versions/<version>.sqlite3`. DevTools also recognizes the older `<name>.sqlite3/` layout used by `2.3.1` and `2.4.0-beta.0`, with `release.sqlite3` and data files such as `default.sqlite3` in the same directory.

The Playground uses `local-playback` for automatic playback and `local-demo` for manual practice. After a page reload, select the new connection before running SQL. If the extension worker stops while you are inspecting a database, the panel requests a fresh snapshot. It resumes the previous selection only when both the document and the database instance still match.

![OPFS shows current data and version history inside the selected database directory](screenshots/beta-opfs.png)

## Implementation notes

See the [discovery charter](agent-docs/01-discovery/04-database-discovery-charter.md) and [beta design and acceptance checks](agent-docs/01-discovery/05-devtools-beta.md). The unpacked extension requests access to pages so it can read page-owned connections in each frame. Use it in a development profile on trusted applications.

## License

Web SQLite DevTools uses [MIT + NO CLAUDE (MITNC-1.0)](https://github.com/wuchuheng/web-sqlite-js-devtools/blob/main/LICENSE). Third-party dependencies retain their own licenses.
