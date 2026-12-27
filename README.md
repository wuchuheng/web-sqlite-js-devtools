# Web SQLite DevTools · 2.0 Beta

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

Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select `build/`. Alternatively, unzip `dist/web-sqlite-devtools-2.0.0-beta.0.zip` and load the extracted directory. Disable older copies of the extension during testing. Reload pages that were open before installation.

## Try it on the Playground

1. On the [Web SQLite homepage](https://web-sqlite-js.wuchuheng.com/#playground), choose **Try it live**. Open Chrome DevTools and choose **SQLite**. Select `local-demo` if prompted.
2. Open **Tables** and choose **users**. Select **Schema** for columns or **DDL** for the definition. In a narrow panel, use the two pickers at the top to change the database or object.
3. Open **Query**. Enter `SELECT id, username, email FROM users ORDER BY id`. Run with Ctrl+Enter or ⌘+Enter. Select part of a script to run just that SQL. Use **Copy**, **CSV** or **JSON** on a result.
4. Open **Log**. Filter by SQL, slow queries, errors, transactions, source or level. **Open in editor** selects the statement without running it. Review parameters before executing it.
5. Switch the homepage to **Replay demo**. The closed instance disappears. Select its replacement explicitly before running more SQL. The editor preserves the draft while the panel and document stay open.

The console runs on the application's connection. **Writes change application data.** The local history keeps up to 50 successful queries per database filename in extension storage. Sites using the same filename can share history. Clear it before sharing a profile. Logs may also include parameter values.

## Which library version does the page need?

| Feature                                                         | 2.3.1 Playground       | 2.4.0 beta             |
| --------------------------------------------------------------- | ---------------------- | ---------------------- |
| Discover open databases and watch connections close             | Yes                    | Yes                    |
| Inspect tables, views, indexes and triggers                     | Yes                    | Yes                    |
| Run SQL, export results and follow logs                         | Yes                    | Yes                    |
| Refresh data after app writes                                   | Manual                 | Automatic after commit |
| Duplicate column names, empty result headers and write metadata | Limited by object rows | Preserved              |
| Version history, development releases and isolated seed preview | Unavailable            | Available              |

To try all features, use the [library beta](https://github.com/wuchuheng/web-sqlite-js/blob/main/specs/DEVTOOLS_BETA.md) in a cross-origin isolated test app. The inspected page provides its own library. Installing the extension does not update the app.

![The beta SQL console displays a large integer, binary data, NULL and duplicate column names](screenshots/beta-console.png)

## Version testing

- **About** reports the active database version, library, SQLite runtime and file path when the library provides them.
- **Seed** runs against an in-memory backup. The preview is discarded, including explicit commits. Allow enough memory for the copy.
- **Migration** creates a persistent development copy and switches the app to it. Review the version and SQL before confirming. Rollback permanently removes newer development copies. Return to the latest formal release before shipping a new migration.
- **OPFS** inspects the top document's origin. Preview text and images or download individual files. A downloaded file from an active database is not a consistent backup. Avoid removing active database files.

## Implementation notes

See the [discovery charter](agent-docs/01-discovery/04-database-discovery-charter.md) and [beta design and acceptance checks](agent-docs/01-discovery/05-devtools-beta.md). The unpacked extension requests access to pages so it can read page-owned connections in each frame. Use it in a development profile on trusted applications.

## License

Web SQLite DevTools uses [MIT + NO CLAUDE (MITNC-1.0)](https://github.com/wuchuheng/web-sqlite-js-devtools/blob/main/LICENSE). Third-party dependencies retain their own licenses.
