# Tables and migration schema comparison

**Status** — Reviewed for implementation. This document defines the behavior to implement and the checks required before shipping.

## User journeys

- Find the right record in a large table, inspect its constraints, edit a value, read the exact statement and confirm a single change.
- Inspect a view, index or trigger from the existing object tree. Follow a foreign key or open its owning table without copying identifiers.
- Compare two stored versions without changing the active migration, executing migration SQL or updating any file.

The [Tables and Query plan](09-object-actions.md) covers row refresh, unsaved edits, copying definitions, opening a SELECT, running SQL files and exporting one table.

Keep the existing connection header, object routes, tabs, copy actions, pagination, theme and compact layout. The active Tables route uses `TablesTab/TableDetail.tsx` and `ExplorerContext.tsx`. The older `TableTab/TableContent.tsx` is outside this flow. The SQL console, OPFS previews and Schema comparison stay separate from the live row editor.

## Browse and inspect

**Filter rows.** Preserve the existing all-column literal search and Enter to apply. Add an optional column selector and operators for contains, equality, inequality, comparisons, IS NULL and IS NOT NULL. Use a single applied filter at a time. Distinguish an empty string from clearing the filter. Hide the value field for NULL tests. Show the applied field and operator on narrow panels. Reset the page on filter or sort changes.

Generate reads against `main`. Quote object and column names with doubled double quotes. Resolve columns from the current schema and operators from a fixed list. Bind values, including quotes, percent signs and underscores. Literal contains uses SQLite's existing lower/instr behavior. Comparisons follow SQLite affinity and collation. Perform filtering and sorting in SQLite before LIMIT and OFFSET. Keep native selection and copying for small results.

**Schema.** Keep Columns and DDL immediately accessible. In the resizable Schema panel, load additional sections on demand for the selected object.

| Section                 | Source and behavior                                                                                                                                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Columns and constraints | Use main.table_xinfo for declared type, nullable flag, default expression, ordered PK positions and generated columns. Include UNIQUE and PK groups from index metadata. Link to highlighted original DDL for CHECK, generated expressions, collations and conflict clauses. |
| Indexes                 | Use pragma_index_list and pragma_index_xinfo scoped to main. Show uniqueness, origin, ordered key columns, direction, collation, expression slots and partial status. Distinguish automatic constraint indexes from named indexes with DDL.                                  |
| Foreign keys            | Group pragma_foreign_key_list by id and seq. Show ordered local and referenced columns, implicit parent PK when omitted and ON UPDATE / ON DELETE actions. Link to a registered parent when available.                                                                       |
| Triggers and views      | Use sqlite_schema.type, name and tbl_name for ownership and links. Keep view Data and DDL accessible. Open the registered trigger or index and its owner through existing routes. Show original SQL for views.                                                               |

Use the main schema for every lookup, even if TEMP shadows a name. Continue showing the base schema if an optional metadata query fails. Page through metadata beyond a single bridge page. Preserve Unicode, quoted, empty and punctuation-heavy identifiers. A missing object must never open a similarly named replacement.

## Row changes

**Entry and review.** Keep click-to-copy in browse mode. Offer Add row in the toolbar and an explicit Edit action for a row. Edit cells inline in one draft row at a time. An insert starts at the top with omitted fields marked Default. Keep the draft in the grid owner so scrolling cells out of view cannot discard edits. Provide Cancel, Review changes and a separate Delete action. Keyboard users can reach every action. Enter in a field cannot commit a mutation.

Review in a modal with the selected database, table, operation, ordered key values, before/after values, highlighted parameterized SQL and the ordered typed bindings. Use the same immutable statement and parameters for confirmation. Explain that triggers and foreign keys can affect other rows. Use an explicit Insert row, Update row or Delete row button and a way back to the draft. Disable repeat submission while pending. Cancel makes no change.

| Object or row                                                        | Insert   | Update and delete                                                                                                         |
| -------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| Ordinary table with a complete non-null primary key                  | Yes      | Match the original ordered key, including all composite parts and WITHOUT ROWID keys. Keep PK fields fixed during update. |
| Ordinary table without a declared PK or with a NULL PK component     | Yes      | Disabled with an explanation. A row number, value match or guessed rowid cannot identify the record safely.               |
| View, virtual table, shadow table, internal object or unknown kind   | Disabled | Disabled. Preserve browsing and copy where available.                                                                     |
| Missing identity, stale or loading data, unsupported transaction API | Disabled | Disabled. Explain how to refresh or reconnect.                                                                            |

Generated and hidden fields are excluded from assignments. Preserve unedited values. Support explicit NULL, empty text, signed 64-bit integers, finite real numbers and hexadecimal BLOBs. Distinguish omitted insert fields from explicit NULL. Validate numeric range and BLOB input before review. Bind every value. Send a default-only insert as DEFAULT VALUES. Reject an update with no changed fields. Surface SQLite constraints and preserve the draft on a recoverable failure.

**Write boundary.** Capture the current selection object, document and instance, explorer revision, main database file, schema version, table DDL and original record when editing starts. Refuse review or confirmation if the selection, revision, object or schema changes. Keep an invalidated draft visibly stale and require a fresh selection of the row. Target the document through the existing inspected-window bridge. Resolve the exact instance in the page and recheck it inside a single database transaction.

In that transaction verify the main file, schema version, table kind and stored definition. Run one bound `INSERT OR ABORT`, `UPDATE OR ABORT` or `DELETE`. Overriding the table's conflict policy prevents a duplicate value from silently replacing a different row. For update and delete match the original ordered PK and every other displayed column using NULL-safe IS with binary text comparison. A change to a different cell must not be overwritten. Refuse incomplete or lossy original values. Require exactly one direct change before commit. Throw on a mismatch or failed guard so the library rolls back. Resolve again before returning from the transaction.

Rows retained during an asynchronous refresh belong to their original request. Enable editing only after the displayed data and current selection, filter, sort, revision and page match. Discard replies for stale selections. A lost reply after dispatch leaves the final commit status unknown. Never retry automatically. Ask the user to refresh and verify the outcome.

Following success invalidate the count, reload the current page and clamp a now-empty last page. Preserve applied filters and sort order. Confirm success even if the row leaves the filtered page. Keep manual refresh available.

## Performance and service contracts

### Large pages with few columns

At 4× CPU throttling and a 128 MiB heap limit, mounting a 500 × 4 page with row actions produced 8,252 elements, a 500 ms task and a 550 ms frame gap. The original threshold only caught pages above 2,000 cells. This missed the cost of per-row controls at exactly 2,000 cells.

Use the existing measured row window whenever a page exceeds 100 rows. Keep the existing wide-grid threshold, fixed-height stream path and ordinary 100-row Query page. Measure the first committed viewport separately from a full scroll. During the scroll validate the actual visible position and four values at each of the 500 ordinals, including the last page, both sort directions and rapid filters. Keep the count-reuse and invalidation assertions. A bounded DOM alone cannot establish correct paging.

### Large BLOBs in live Tables

The live grid automatically reads a page. Request explicit columns and use SQLite's runtime `typeof` and `length` for every source column. Declared types cannot predict whether a cell holds binary data. Cap each BLOB at 64 KiB and reduce that allowance to keep the page's combined raw BLOB payload within 4 MiB even if every cell contains binary data. The Chrome bridge expands each byte into a JSON number. Never hex-encode a large value or send the full binary payload just to display its length.

**Design review.** A literal marker such as `BLOB · 104857600 B` could also be real user text. Tag text and omitted lengths separately in the SQL projection so even a full-width SQLite table needs no extra metadata columns. Decode real text and leave omitted properties absent from row objects. An incomplete record cannot satisfy the editor's original-row check. Label the omitted cell, explain the read-only state and disable copying that cell or the whole row. Small BLOBs retain exact bytes and copy support. Bind filter terms and explicitly qualify sort and filter columns against the source so a placeholder never determines order or NULL membership. Keep this projection opt-in for Tables. SQL opened in Query still shows the user's ordinary SELECT.

Test dynamically typed and declared BLOB columns, a user-supplied label identical to the display marker, quoted identifiers, paging, sorting, NULL tests and an ordinary small BLOB. A real 10–100 MiB fixture must return a byte count to the grid without crossing the extension bridge as a BLOB.

### Shared APIs

- Extend `getTableSchema(target, table)` with `columns[].hidden` and an optional stamp containing `file`, `schemaVersion`, `kind` and `canWrite` for transaction availability. Read main.table_xinfo, main.sqlite_schema, pragma_database_list, main.schema_version and pragma_table_list. Missing evidence disables row writes.
- Extend `queryTableData(target, sql, limit, offset, params?, knownTotal?)` with an optional exact total. Keep one successful count in the mounted table, keyed by selection identity, main file, table, typed filter and revision including manual refresh. Page number, page size and sort order leave the count unchanged. Only pass a cached count for ordinary tables. The page must also expose onChange. Legacy connections without notifications, views and virtual tables always recount. Discard late results and invalidate on refresh, change notification, reconnection, mutation, migration or rollback. Never use the sidebar estimate for a filtered total.
- A separate `services/tableMutation.ts` owns the single transaction and typed parameter transport through `inspectedWindowBridge`. Bind BigInt as decimal text and use CAST AS INTEGER in the reviewed SQL because the beta.1 debug logger rejects BigInt parameters. Tag binary data as bytes across Chrome JSON serialization. Use currentSelection and selectedRevision around the call. The injected function must be self-contained and target the reviewed document. Never fall back to a second execution path.
- Extend `useGridWindow(rows, columns, height, types?, horizontal = false)`. Array input preserves existing paging. A numeric row count supports fixed-height streamed results without resetting scroll on append. The caller remounts for a new stream. For wide grids virtualize columns on the same scroll element with stable widths, a small overscan and before/after spacer cells. Return columnIndices, column(i), headerBefore, headerAfter, cellBefore and cellAfter alongside the existing row API. Match header and body offsets, expose absolute aria-colindex and aria-colcount, keep sticky headers and preserve access to the last cell. Keep row actions reachable on horizontal scroll. This bounds mounted elements while SQLite still supplies the requested page.

## Migrations → Compare schema

Offer Compare schema when two versions are available. Default to the selected migration and its predecessor in history order. When the initial entry is selected, compare it with its immediate successor. Allow either side to be changed, label the direction explicitly, disallow identical versions and keep Current unchanged. Handle the initial version, a history with an older default entry, and development copies. Keep SQL, Config, Preview data, export and rollback behavior independent of comparison.

Resolve each path with the selected scope and `versionFile`. Read the two actual files sequentially with `openSnapshot` and close each worker in finally. Reuse its file-size capability, including large-file support above 32 MiB. Read sqlite_schema entries in deterministic type/name order, excluding SQLite-internal names. Page until complete. Treat truncation without forward progress as an error. Cancel or discard stale reads when the selection, pair, version list, revision or view changes. Missing, locked, oversized or unreadable files must name the failed side and offer a retry. Never substitute the active connection or interpret failure as an empty schema.

Show counts and grouped Added, Removed and Changed entries for tables, views, indexes and triggers. Compare exact stored DDL by object type and name. Highlight before and after definitions in two panes, stacked on narrow panels. Explain that a rename appears as removal plus addition and formatting differences can change stored DDL. A schema comparison describes the files as read. It does not compare rows or infer historical data from the recorded migration script. Show a distinct no-schema-changes state for seed-only updates.

## Acceptance checks

1. Run scoped unit tests with in-memory SQLite. Exercise quoted names, NULL, empty text, signed 64-bit bounds, BLOBs, omitted defaults, generated columns, composite PK order, NOCASE, UNIQUE ON CONFLICT REPLACE, TEMP name collisions, missing keys and views. Verify stale-row conflicts and rollback on zero or multiple direct changes. Check both directions of the schema comparison, same-name objects of different types, unchanged DDL and truncated reads.
2. In `scripts/e2e/tables.cjs`, use an isolated fixture with a disposable editable table. Verify cancel, review bindings, insert, inline update, delete, error recovery, keyless and view restrictions. Change a row from the inspected page between review and confirmation. Verify the page value survives, including after a reload. Exercise indexes, foreign keys, constraints, trigger navigation and generated fields.
3. Preserve the existing 100,000-row paging, rapid-filter and 500 × 96 checks. Count actual generated COUNT reads on repeated paging and sort, then change a filter, refresh, mutate the database and reconnect. Verify that counts refresh. Assert the mounted column count is bounded independently of total width. Scroll to the bottom right, back to the first column and inspect the real cell values and action labels.
4. In `scripts/e2e/storage.cjs`, compare actual versions before rollback, check added and removed definitions in both directions and verify current version, active file and rows stay unchanged. Exercise missing or unreadable snapshots and switching away during loading. Include light, dark and narrow layouts. Run browser tests only on isolated local fixtures.
