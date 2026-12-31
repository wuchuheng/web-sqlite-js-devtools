# Query and Log under load

**Status** — Reviewed for implementation. This design extends the [beta panel](05-devtools-beta.md). It applies to the inspected connection. A SQLite file opened in **OPFS** keeps its separate preview and limits.

## Choose an action

| Action                        | Execution                                                                                                    | Result                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Run SQL** or Ctrl/⌘ + Enter | Send the selection or editor text to the live connection once. Writes and scripts retain existing semantics. | Show the first result and the reported duration, changes, row ID and truncation flag.               |
| **Run SQL File…** (V2)        | Preview the script, optionally test on a copy, then confirm execution on the named database.                 | Show the [file outcome](09-object-actions.md#run-a-sql-file) separately. Keep the editor intact.    |
| **Stream rows**               | Open a snapshot for one read-only statement. Let SQLite validate it.                                         | Show the first batch immediately, continue in order and display the number received until complete. |
| **Explain**                   | Ask the library to plan one read-only statement on a snapshot.                                               | Show the query plan as rows without running the original statement.                                 |
| **Stop**                      | Cancel the identified operation, including the wait for the first batch.                                     | Await the outcome. A committed write stays committed.                                               |
| **CSV** or **JSON**           | Encode the completed result of this run in order.                                                            | Download all rows received from that run, including those outside the viewport.                     |

Detect the capability on the selected database. A page using `web-sqlite-js@2.4.0-beta.1` retains the existing live path with a maximum of 10,000 returned rows. Earlier pages keep their existing adapter. Disable snapshot and cancellation actions when unavailable and explain which capability the app needs. The installed extension version cannot establish the inspected page's capabilities.

Keep **Run SQL** as the default. If the live result is truncated, display the limit and identify the export as partial. Explain that streaming starts a new read at the time the user clicks **Stream rows**. A previous live result may differ. Never append a limit, issue a count, replay the text, or automatically switch modes after a failure. In particular, prefixing an unvalidated script with `EXPLAIN QUERY PLAN` can leave subsequent writes executable.

## Connection and run lifetime

The panel generates a fresh UUID before issuing work. The bridge binds it to the selected tab, document, frame, name and database instance. The extension service exposes the following calls from `services/querySession.ts`. Every response uses the existing `ServiceResponse` envelope.

| Call                                              | Result                                             |
| ------------------------------------------------- | -------------------------------------------------- |
| `supportsCursor(target)`                          | Boolean capability for this connection             |
| `startQuery(target, runId, sql, mode, batchSize)` | First `QueryPage` for `run`, `cursor` or `explain` |
| `readQuery(target, runId, batchSize)`             | Next `QueryPage` of the same snapshot              |
| `stopQuery(target, runId)`                        | Completion of cancellation or cleanup              |

A page extends `ConsoleResult` with `done`, `streaming` and `canStop`. Request up to 500 rows for the first response and 1,000 per subsequent pull. Paint the first and last batches immediately and refresh progress at most every 50 ms between them. The 2 MiB raw-value budget can produce short batches. Only `done` establishes completion. Treat a non-final batch with no rows as a protocol failure so the UI cannot loop forever. Surface an oversized cell error without silently dropping the row. Preserve positional cells, duplicate column names, empty result columns, and tagged integers and binary values at every boundary.

Allow one run and one pending fetch per panel. Pull the next batch after storing the previous one. Yield between batches so the panel stays usable. The service releases the statement on completion. On failure, Stop, navigation or target loss, release outstanding work by its original identity. Ignore late replies even if the user reopens a database with the same name. Never stop another panel's request. If a cancellation is unconfirmed, report that outcome. Keep the editor selection and SQL captured at the start of a run.

Record each successful **Run SQL** or **Stream rows** from the editor once in Query History. Exclude Explain, failures, cancellations and scripts run from files, including tests on a copy. Keep connection logs independent of this history rule.

A user may press Stop before the first row, while SQLite is working, between batches or as the last reply arrives. Disable repeated clicks during cancellation. A stop request alone cannot establish whether a live command took effect. Preserve a successful final reply if it won the race. If a stream ends early, discard incomplete rows and block export. If the user cancels a file conversion, keep the complete result available. An expired snapshot requires a new explicit request.

The snapshot covers the inspected main database. It can require time to create before any row appears. SQL involving temporary state, a script or a write can fail the snapshot checks. Keep the error actionable and the live command available. No capability probe or Explain request should mutate the app.

## Result storage and export

Query exports the rows received from the executed statement, including any SQL limit. The [single-table export](09-object-actions.md#v3-export-all-rows-of-one-table) starts a separate snapshot to read every row.

Keep a row offset and an immutable Blob per encoded batch inside the panel. Index by actual row counts. Resolve a row index against cumulative batch offsets. Decode only visible batches and a small bounded set of neighbors. Ignore a decoded batch that belongs to an obsolete scroll position or run. A scroll back reads those same bytes. A newer application write must not change older rows or an export. Discard the batch list, decoded cache and pending reads on replacement, disconnect or unmount. Do not persist query rows in the inspected origin, extension OPFS or local storage.

Use the [shared grid window](07-tables-and-diff.md#performance-and-service-contracts) with the cumulative row count, a fixed row height and a stable width per column. Keep each cell to a single visual line even if it contains newlines. Keep only the viewport and overscan mounted, including horizontal windowing for wide results. Appending rows must not reset either scroll position. A new execution resets the position. Keep absolute row numbers, column order and accessible counts. Retain the live path's 100-row pages.

Use the existing typed JSON layout with ordered `columns` and positional `rows`. Preserve `$integer`, `$blob`, nulls and text. CSV writes one header and uses the same escaping and formula protection for aliases and text as the clipboard. Build a download from sequential Blob parts. Never concatenate a whole stream into a string. Show the number of exported rows during conversion and support cancellation before handing the file to Chrome. Revoke object URLs after use. Do not publish a partial streamed file after an error or cancellation. In streaming mode copy only the visible range with its column headings and identify the range. The existing capped live result keeps its copy behavior.

Memory accounting separates the decoded JavaScript working set from the browser's backing storage. Encoded results scale with their byte size. The library also needs a snapshot of the source database. Report resource errors and release temporary data. Do not advertise unlimited result size.

## Connection log

Retain the latest 500 entries by default. Offer 100, 500, 1,000 and 5,000. Persist only the selected capacity. A smaller limit drops the oldest entries immediately, including from a paused view. Increasing it affects future arrivals. Keep insertion constant time using bounded storage and materialize a stable snapshot for subscribers at most once per animation frame. Preserve identity across virtual scrolling, migration markers and filtering. A new target starts with an empty buffer. Keep revision notifications independent of log rendering. Event payloads vary in size, so capacity measures the number of entries.

**Pause** freezes the visible set while arrivals continue in the bounded buffer. **Resume** shows the newest retained entries. **Clear** clears the live and paused views. **Export JSON** captures the filtered entries in display order at click time, including matching entries outside the DOM. Preserve SQL, parameters, timestamps, source, level, duration, migration and transaction context where available. Explain that SQL and bound parameters can contain sensitive data. Export is a local user action. Nothing is uploaded.

## Verification

Use the native Chromium harness with isolated fixtures for both `2.4.0-beta.1` and the cursor-capable build. Detect support in the inspected page and assert the expected branch for each fixture. Record panel timings, frame gaps, long tasks, heap and mounted elements separately from the application query.

1. On both versions verify 9,999, 10,000 and 10,001 rows, truncation notices, exported row counts, empty results, duplicate names, text, large integers, BLOBs and one write with `RETURNING`.
2. On the cursor-capable version stream 100,000 ordered rows. Check first, middle and last rows, then return to the start. Verify both downloaded files against the fixture's values and ordering. Scroll the 96-column result to its far edge and bound mounted rows and cells.
3. Reject a write and a trailing statement in snapshot mode. Check that an Explain plan contains useful details and does not modify data. Stop a long operation and run another query successfully. Check that stale responses cannot repopulate a new selection.
4. Drive 640 events through the default 500-event buffer. Change capacity, filter, pause, export and compare the entire download to the visible set. Verify eviction order, resume, clear, scrolling and target isolation.

Run `SQLITE_PACKAGE=/path/to/unpacked/package node scripts/e2e/run.cjs deep-query` with a cursor-capable fixture for the extended check. Each of the 1 million and 10 million ID runs uses a single recursive SQLite query and a new snapshot. The panel must display the first ID before completion. Check 29 positions per result, including the middle, the final row and the return to the start. Verify the returned ID and row number are visible on a 16,000,000 px scroll track and that fewer than 60 rows are mounted. Record p50 and p95 from the scroll request until the row is populated and visible. Sample panel JavaScript heap each 250,000 rows and flag growth of 128 MiB or more. This does not measure Chromium Blob backing storage or the database worker.

## Design review

- A second execution for export could change random values or repeat a side effect. Reuse the captured batches for every download.
- Persisting query data to an extension directory would require crash cleanup. Use temporary Blob parts owned by the panel and keep application files untouched.
- The live pager resets its scroll when rows change. Give a growing stream a numeric count and reset only on a new run.
- Keep application data changes independent of log preferences. A paused or filtered log must not suppress explorer refreshes.

QueryPage.duration measures this batch. Stop is idempotent and only requests cancellation. The original response establishes the outcome. Only a confirmed interruption yields an error prefixed with `AbortError:`. A successful result wins a late Stop.

A 100 MiB binary binding cannot be JSON-expanded into one numeric property per byte in a synchronous log event. Report a binary length for large bindings above 1 KiB. Preserve small diagnostic values. Keep this guard independent of Query results and database downloads.
