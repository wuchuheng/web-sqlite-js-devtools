# Working with SQLite objects and SQL files

**Status** — V1–V3 are implemented in the live DevTools panel. These milestones are independent of the extension and library version numbers.

Suppose you are looking at a query result and need the definition of `users`. In our Chromium test, opening the table ran five reads. Copying its DDL ran none. Returning to **Query** ran one more read for completions and restored the SQL draft, but the result was gone. V1 lets you copy the definition without leaving your work.

| Stage                                       | User goal                            | Scope                                                                                       |
| ------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------- |
| [V1](#v1-refresh-edit-and-copy)             | Keep my place and my edits           | Fix **Refresh rows** and protect row drafts first. Then add **Copy Name** and **Copy DDL**. |
| [V2](#v2-prepare-queries-and-run-sql-files) | Query a table or prepare test data   | Open a SELECT from the sidebar or run a local SQL file with an optional test on a copy.     |
| [V3](#v3-export-all-rows-of-one-table)      | Share all rows of one ordinary table | Export a single snapshot to XLSX, SQL or JSON.                                              |

## Sidebar actions by scope

**Find objects** stays visible while the sidebar is expanded. Escape clears the filter. The current database and each visible object have persistent **⋯** buttons and the same actions on right-click.

| Scope                                 | Actions                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| Current database                      | Open Query, Run SQL File…, Copy Database Name, Export Database…, Refresh Database |
| Tables and views                      | Open Table or Open View, View Schema, Copy SELECT                                 |
| All objects                           | Copy Name, View DDL and Copy DDL when a definition exists                         |
| Current database's tables and views   | Open SELECT in Query                                                              |
| Current ordinary table in the catalog | Export all rows…, Delete Table…                                                                  |
| Displayed table or view grid          | Refresh rows                                                                      |

Opening Query preserves the draft and waits for a user command. Both SQL file entry points use the same preview and confirmation. Both database export entry points offer SQLite3 and SQL. Use the active file even when a historical migration is selected. Convert one independent snapshot in a disposable worker. Restore the SQL in an empty database and verify schema objects and rows. For unsupported virtual tables, direct users to SQLite3.

**Delete Table…** defaults to Cancel. Show the database, migration and ordinary table before dropping it. Recheck the connection, file, schema version and definition inside the write transaction. Block incoming foreign keys from other tables to prevent cascading deletes. Refresh the catalog after success.

Refresh Database updates the selected database only. Copy SELECT uses the same quoted preview as Open SELECT in Query. Viewing DDL uses the catalog without loading the grid. Viewing schema opens the grid and reads column and relationship metadata.

## V1. Refresh, edit and copy

### P0. Refresh only the current rows

In a Chromium fixture with `users` and `orders`, **Refresh rows** on `users` issued eight statements. They included the SQLite version, the full object list and counts for both tables. [ExplorerContext](../../src/devtools/components/TablesTab/ExplorerContext.tsx) previously used the same manual refresh signal for connection information, the catalog and rows.

Give **Refresh rows** its own scope. Invalidate the [grid's cached total](../../src/devtools/components/TablesTab/TableDetail.tsx) for the applied filter and reload the current page. Keep **Refresh structure and rows** as the explicit broad refresh. Preserve the existing change notifications and [schema and write safeguards](07-tables-and-diff.md#row-changes).

- On an unchanged connection and schema, verify that refreshing `users` skips version discovery, catalog enumeration and counts of unrelated tables. Keep necessary identity and schema checks. Measure which statements run rather than imposing a fixed count.
- Preserve the filter, sort, page size, current page and scroll position where possible. If the last page disappears, show the last valid page. A manual refresh while paused picks up pending changes once and leaves **Auto refresh** off.
- A schema change or uncertain dependency can require broader invalidation. Exercise views, virtual tables, shadow tables and connections without scoped notifications. Reject stale replies and keep newer pending changes visible.

### P0. Protect unsaved row edits

Editing a value in `users`, opening `orders` from the sidebar and returning to `users` previously lost the draft without a prompt. The database value stays unchanged. The [object route](../../src/devtools/components/TablesTab/TablesTab.tsx) remounts the grid that owns the [row draft](../../src/devtools/components/TablesTab/RowEditor.tsx).

- Only prompt for a changed field value or type. An untouched or restored draft can be left freely. Block navigation while saving. Before user navigation would discard an unsaved insert or edit, offer **Stay** by default and **Discard changes**. Staying keeps the values and selection. Discarding completes the requested navigation without writing. A clean grid needs no prompt.
- Check sidebar links, switching or closing object tabs, compact pickers, database and panel changes, and back/forward navigation. Protect the draft at the point where it would be lost. Copying an object leaves it untouched.
- Keep the existing review and confirmation flow. A pending write stays bound to its original target. If the outcome is unknown, ask the user to verify it. Never replay a draft or write on a replacement connection, even with the same name. Forced page reloads and disconnects have no draft persistence guarantee.

### P1. Copy from an object row

The [object tree](../../src/devtools/components/Sidebar/ObjectTree.tsx) already groups **Tables**, **Views**, **Indexes** and **Triggers** when present. Keep left-click navigation, search, paging and compact pickers. On visible object rows, expose the same actions through right-click and a keyboard-accessible **More actions** button. Escape closes the menu and returns focus.

| Action        | Available on                        | Clipboard contents                                                                                       |
| ------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Copy Name** | All four object types               | Exact object name, including case, spaces and quotes.                                                    |
| **Copy DDL**  | Objects with a nonblank `sql` field | The single definition in the loaded catalog. A paused or inactive database may show an older definition. |

Use the clicked row's document, connection instance, object type and name. Close a stale menu if the target disappears or its definition changes. Reuse [DDL copy feedback and fallback](../../src/devtools/components/TablesTab/SchemaDDLView.tsx). Report clipboard failure.

**Acceptance.** With two same-named tables in different frames, copy from the inactive one. Verify the exact clipboard text, zero additional SQL for opening, closing or copying, and no switch of database or tab. Repeat with an active query, a completed result and an unsaved row. Each must remain intact. Check missing DDL, keyboard access and a menu near the viewport edge.

## V2. Prepare queries and run SQL files

### Open a SELECT in Query

The grid already offers **Open SELECT in Query**. Put that action on the current database's table and view rows so users can skip the grid read. Leave indexes, triggers and inactive databases out of this action.

Reuse [identifier quoting and SELECT generation](../../src/devtools/components/TablesTab/explorer.ts) and [Query's draft insertion](../../src/devtools/components/QueryTab/QueryTab.tsx). For a table named `a"b`, the default preview is `SELECT * FROM main."a""b" LIMIT 50;`. Use ordinary SQL without the grid's encoded display values.

**Acceptance.** Start with a saved SQL draft. Append and select the generated statement once, leaving the existing text intact. Wait for explicit execution. Opening Query may read completion metadata. It must skip the grid count and page query. Apply V1's row draft protection and block the shortcut if it would interrupt a running query. Verify that a replaced connection cannot receive the action.

### Run a SQL file

A developer has a `seed.sql` file that creates tables and inserts test data. They want to run it against the current database while keeping their unfinished query and its last result.

1. Choose **Run SQL File…** in the current database menu or beside **Run SQL** in Query. Pick one local UTF-8 `.sql` file. Read it in full before offering execution. Reject empty, invalidly encoded or oversized files with an explanation. Limit the first release to 1 MiB. Test the full preview and both execution paths at the boundary, and reject one byte over it before reading.
2. Show a read-only preview with the file name, size, encoding, database, frame and active version. Warn that committed changes can survive an error and SQL may appear in Log. Choosing, previewing or cancelling a file runs no SQL. Keep editor shortcuts inactive in the dialog.
3. Offer **Test on copy**, **Cancel** and **Run on local-playback**. Use the actual database name in the last button. Focus **Cancel** initially. If the document, connection instance or active version changes, invalidate the confirmation. Never redirect a pending action to a replacement database.

**Test on copy** is optional. Reuse [seed preview](../../src/devtools/services/databaseService.ts) to run the captured text on a disposable in-memory copy. Report the outcome and leave the live database unchanged. A duplicate key ends the test. Close the dialog and select a file again to review another attempt. A restricted command such as `PRAGMA foreign_keys=ON` can prevent testing even when live execution would succeed. Explain unavailable or restricted previews. A successful test cannot guarantee a later run. A test never starts a live run. Ordinary data writes leave execution available but mark an earlier test as potentially outdated. Recheck the connection and migration at dispatch. Require fresh confirmation if the target changed or cannot be verified.

**Run on the selected database** sends only the reviewed file text once through [live execution](../../src/devtools/services/querySession.ts). Let SQLite parse the script and honor its transaction boundaries. Avoid splitting on semicolons or wrapping the file in another transaction. Respect the [one-run limit](06-query-and-log.md#connection-and-run-lifetime) across editor, test and live actions.

Show elapsed time and offer **Stop** where supported. Wait for a confirmed outcome. The API reports duration and changes on success. It provides no completion percentage or count of imported rows. Let existing change notifications update Tables. On failure, interruption or a lost response, explain that earlier changes may have committed and ask the user to verify the database before another run. Never retry automatically.

**Acceptance.** Keep the draft, selection and previous results intact. Neither file action saves the script to Query History. Preserve emitted logs and leave user-initiated SQL unmarked. Verify the following cases in Chromium.

| Scenario                                                                                          | Expected outcome                                                                                                            |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Test a CREATE TABLE and two inserts, then run the file explicitly                                 | The table appears only after live execution. Preserve a semicolon inside a text value.                                      |
| Insert a duplicate key midway through the script                                                  | The test leaves the original untouched. On a live run, previously committed inserts remain and later statements do not run. |
| Repeat the failure inside a single unfinished transaction                                         | The console rolls back that transaction. A previous explicit COMMIT still stands.                                           |
| Cancel, press Ctrl/⌘ + Enter in the preview, or reopen the same database name before confirmation | No live execution.                                                                                                          |

## V3. Export all rows of one table

**Run SQL** returned 10,000 of 10,001 rows in the test fixture. Its JSON download contained those 10,000 rows. **Stream rows** on an unrestricted SELECT returned all 10,001. The `LIMIT` in V2's generated SELECT still applies when streamed.

Offer **Export all rows** from the sidebar for ordinary tables in the current database. Export the data as of snapshot creation. Recheck the ordinary table before opening the snapshot and require reselection on a detected schema change. Identify the database, table and format before starting. Explain that this includes rows outside the current filter and page. Keep Query's result export and the header's database file export separate.

- Exclude views, virtual tables and shadow tables. Check the [catalog's table type and `indirect` flag](../../src/devtools/services/databaseService.ts). If the catalog is known to be stale or the table kind is uncertain, require a refresh and a fresh selection.
- Respect the [one-run limit](06-query-and-log.md#connection-and-run-lifetime). Disable export while Query runs and prevent a second run during export. Leave the editor, results and history intact.
- Use one [read-only snapshot cursor](../../src/devtools/services/querySession.ts) for a quoted SELECT without a preview limit or grid filter. Reuse [batch export](../../src/devtools/components/QueryTab/batches.ts) and the [typed JSON format](06-query-and-log.md#result-storage-and-export). No preliminary count or second execution is needed.
- **XLSX** creates a single worksheet with column headers. Encode text as inline strings, including formula-like text and large integers. Represent NULL as a blank cell and BLOBs as hexadecimal text. Reject worksheet or cell overflows before downloading. Query result downloads retain CSV.
- **SQL** writes the catalog CREATE TABLE and INSERT statements in a transaction. Read writable columns in declaration order during the table check. Let SQLite quote each value and recompute generated columns on import. Exclude DROP statements, standalone indexes and triggers. A script can exceed the 1 MiB file runner limit.
- Show progress and allow cancellation. Wait for `done` even after a short batch. Start a download only after successful conversion. Explain missing cursor support, oversized rows and resource errors. Never fall back to a capped result.
- On cancellation, database switch, connection loss or panel exit, stop the original operation, release temporary data and ignore late replies. Recheck the target before downloading.

**Acceptance.** Verify all three formats on empty and 10,001-row tables with a restrictive grid filter. Check headers, quoted text, NULLs, large integers and binary data against the format rules. Change data mid-export and verify one consistent snapshot. Cancel or replace the connection with a same-named one during reading and conversion. Neither case may produce a file.

## Verification and deferred work

The initial measurements above describe DevTools `ab09684`. The [Chromium suites](../../scripts/e2e/README.md) exercise the updated production panel against `web-sqlite-js` 2.6.0 and 3.0.1. Run `node scripts/e2e/run.cjs refresh actions delete-table files export-table` after building the extension.

- V1 checks the SQL issued by row refresh, confirms zero reads during copy and exercises navigation with a dirty row.
- V2 checks draft and result preservation, a 1 MiB padded script on both execution paths, partial commits, rollback, interruption and migration changes.
- V3 checks XLSX and JSON and restores SQL scripts in an empty SQLite database for empty and filtered tables. A write after snapshot creation leaves all 10,001 exported rows intact. Cancellation and same-name connection replacement during reading and encoding produce no download.

The existing `tables`, `query`, `logs`, `reconnect` and `deep-query` suites provide additional regression coverage. The 10-million-row streaming check measures reading and scrolling only.

Keep all SQL entries available in Log and preserve user-selected filters. Preserve the optional `devTool` role on supported automatic inspection requests. Running SQL in Query stays unmarked even when the text matches an automatic read. No stage needs SQL polling or classification by statement text.

Defer the empty-database CREATE TABLE template, loading a file into the editor for modification, CSV or JSON bulk import and large backup restoration. Group menus and visual schema editing remain outside these three stages.
