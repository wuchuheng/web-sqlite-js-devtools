# Web SQLite DevTools load tests

## Run the production panel

Use Node 22.20 or newer in the extension checkout.

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

The runner opens a temporary Chromium profile, serves the pinned npm library on loopback with isolation headers, opens the native DevTools SQLite tab, then verifies its inspected tab ID. It creates disposable OPFS databases. All writes, migrations, destructive seed previews and rollbacks target that fixture. No existing profile or site data is used.

```sh
# Run selected suites on an existing production build
node scripts/e2e/run.cjs tables query snapshot logs storage
node scripts/e2e/run.cjs database-motion
node scripts/e2e/run.cjs refresh actions delete-table files export-table
node scripts/e2e/run.cjs logs reconnect

# Compare another unpacked extension
EXT=/absolute/path/to/unpacked node scripts/e2e/run.cjs

# Record a separate Chrome performance trace
TRACE=1 node scripts/e2e/run.cjs

# Repeat large-file creation in ten clean profiles without extensions
node scripts/e2e/opfs-control.cjs
```

The `refresh` suite checks live and manual refresh, pending changes, stale edits, view dependencies and indirect FTS5 updates. It verifies that a refresh preserves the filter, sort order, page and scroll position. With table-aware notifications, writes to another table must update its sidebar count without reloading the visible grid or invalidating a draft. The application’s SQL log records grid reads.

The `logs` suite runs identical SQL in the app, in **Query** and during a panel refresh. All entries must stay visible. With a library that supports log roles, only the panel reads carry `devTool` in the list and JSON export. The `reconnect` suite stops the extension worker while **Log** is paused. It checks that the original view, filter and entries survive without extra SQL. It also drops a commit notification and checks that the next database snapshot brings the grid up to date.

The `database-motion` suite opens and closes a second database, checks both lists with and without reduced motion, then holds the final exit halfway through and reopens the same name. It checks the live count, row height, opacity, selection and cleanup of the old instance.

Each panel run prints its directory under `package/e2e/`. Inspect `report.json`, PNGs, downloads, and optionally `trace.json.gz` in the Chrome Performance panel. The trace records user timing marks for each measurement. Tracing adds overhead. Keep trace runs separate from benchmarks. Repeated JSON downloads use the same filename, with each verified before the next.

The pinned dependency covers the legacy path. For the full feature suite, point the fixture at an extracted npm package with the new APIs, then run each command in a separate Chromium session. The [2.0.1 results](2026-12-28-beta2.md) record the package and run conditions.

```sh
export SQLITE_PACKAGE=/absolute/path/to/extracted/package
node scripts/e2e/run.cjs tables query snapshot logs storage
node scripts/e2e/run.cjs query
node scripts/e2e/run.cjs binary
node scripts/e2e/run.cjs scale
node scripts/e2e/run.cjs deep-query
HEAP_MIB=128 CPU_RATE=4 node scripts/e2e/run.cjs tables snapshot logs
SOAK_MINUTES=1 node scripts/e2e/run.cjs endurance
SOAK_ONLY=1 SOAK_MINUTES=480 node scripts/e2e/run.cjs endurance
node scripts/e2e/opfs-control.cjs
node scripts/e2e/opfs-recovery.cjs
```

The recovery test delays one flush in its own disposable database. It requires the 2.4.0-beta.2 library. The stand-alone soak commits a balanced transaction, verifies the sum, waits for the corresponding log entry and checks worker counts every 30 seconds. It reloads at the end. Keep this separate from the 100 reloads, 100,000 log queries and 1,000 connection cycles of the full endurance suite. The CPU setting applies to the DevTools target. The heap option sets V8 old space and does not limit total browser memory.

The object action suites run on request. `actions` checks scoped refresh, draft protection and clipboard actions. `delete-table` covers cancellation, incoming foreign keys, replacement and confirmed deletion. `files` supplies browser File objects to the picker input and checks SELECT insertion, test copies, live execution and target changes. `export-table` reads the downloaded files and checks snapshot consistency, cancellation and connection replacement.

## What counts as a pass

| Area                | Workload and assertions                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery           | Open `bench`, write 100,000 rows, reload and reopen without inserting. Check count and sum 15,000,150,000. Check simultaneous databases with the same table name, independent results and close events.                                                                                                                                                                    |
| Tables              | Check every field on sampled pages, including page 200 of 200 at 500 rows per page, ascending and descending. Submit four filters, verify the last group's two pages, literal wildcard search, empty result and reset. Reach row 500, column 96 of a computed view.                                                                                                        |
| Query               | Compare a direct app query with a console query without LIMIT. Check 9,999, 10,000 and 10,001 rows, warning text, all 10,000 JSON rows, page reset, duplicate names, Unicode, NULL, blob and signed 64-bit maximum. Scroll across a 96-column query and change pages.                                                                                                      |
| OPFS                | Check a 1,000-row capped result from a 100,000-row view, middle and corner values, the 8 MiB limit, rejected DELETE, interruption of a 100,000 × 100,000 cross join, successful recovery, and opening an old preview log entry. Read a 34,177,024-byte SQLite file by range, then open metadata.                                                                           |
| Live logs           | Execute 640 sequential application queries. Confirm latest and earliest retained SQL, eviction at 500, expansion, scroll back, source and text filters, two arrivals while paused, resume and clear.                                                                                                                                                                       |
| Versions and export | Preview a delete without changing the live data. Create a development version, verify the recorded migration and seed, select another history entry, then export the active SQLite file and restore its SQL dump into an empty database. Independently check the filename, `PRAGMA integrity_check`, row count, arithmetic and migration results with Node SQLite. Roll back and verify the second database stayed intact. |

The fixed 1320 × 722 panel has regression limits for mounted content. Tables must mount at most 9,600 data cells for the wide page. Wide Query must mount fewer than 50 rows, OPFS at most 100, live Log at most 100 and preview Log fewer than 40. These project-specific limits allow overscan. Exceeding one records a failure and lets later scenarios finish. Incorrect values, missing actions or timeouts abort the run. Unexpected console errors, network failures and uncaught exceptions fail the run.

Additional checks with the new library include cancellation and recovery, query plans, full CSV and JSON from a captured sequence, checked row edits and migration schema comparisons. The scale suites exercise 10–100 MiB binary values, 50 open databases, 100 migrations, 1,000 tables, 1,000 columns and 10 million rows. The direct export control uses a separate SQLite implementation to read a File after the source changes and closes.

## Earlier 2.0.0-beta.5 measurements on 2026-12-28

Chromium 143.0.7499.4, Playwright 1.57.0, Linux on an i9-12900F, headless, no CPU throttling. The application used `web-sqlite-js@2.4.0-beta.1`. The baseline was the archived 2.0.0-beta.5 build from `98ce19a`. The candidate used the same manifest version. Their asset filename fingerprints start with `fffc7f9eac32` and `d8908ecb16ae` respectively.

[Raw measurements](2026-12-28.csv) cover three fresh profiles per build, run sequentially. The table shows median elapsed milliseconds. The four-column console query ran three times per profile after the boundary cases, giving nine samples per build. Each other row has three samples. These are local observations with a small sample, unsuitable for percentile or cross-machine guarantees.

| Operation                                              | Baseline ms | Candidate ms | Baseline → candidate mounted content |
| ------------------------------------------------------ | ----------: | -----------: | ------------------------------------ |
| Open 100,000-row table                                 |          85 |           94 | 50 → 50 rows                         |
| Last page, ascending                                   |         131 |          114 | 500 → 500 rows                       |
| Four successive filters                                |         953 |        1,027 | 500 → 500 rows                       |
| Tables, 500 rows × 96 columns                          |         931 |           90 | 48,000 → 2,304 cells                 |
| Query without LIMIT, four columns                      |          88 |          105 | 100 → 100 rows                       |
| Query without LIMIT, 96 columns                        |       1,143 |          868 | 100 → 15 rows                        |
| Snapshot query, 96 columns                             |       1,155 |          120 | 1,000 → 15 rows                      |
| 640 application queries through the last visible event |       4,754 |          385 | 500 → 18 entries                     |
| Log filters                                            |          98 |           65 | 500 → 18 entries                     |

Elapsed time includes the UI action, transport, assertions, and two animation frames after the expected state. The runner uses CDP mouse input after hit testing, CodeMirror text input, form events and scroll positions. `sqlMs` is the console's reported SQL duration. `maxFrameGapMs` measures the largest interval between animation frame callbacks in the panel. `longestMs` uses the Long Tasks API. A zero means no task at the 50 ms threshold was observed. Element counts and JS heap samples are end-of-step snapshots. They exclude a full accounting of SQLite WASM, worker and browser memory.

### Findings and limits

- The app received **all 100,000 rows** in a median of 489 ms on the candidate. The console received **10,000**, displayed the truncation warning and exported exactly those 10,000 via JSON. The independent SQLite export contained all 100,000. The main console still pays for transfer of up to 960,000 values in the wide case. Its maximum measured frame gap was 147 ms.
- Grids window the rows above 500 rows or 2,000 cells. Logs window variable-height entries and update the live display once per animation frame. The largest observed long tasks on wide Tables and snapshot queries went from 634 and 1,102 ms respectively to none recorded. The small four-column console and filter medians increased in this sample. A 500-row narrow page still produced a 67 ms task.
- All three candidate runs completed the five suites with zero reported errors. All three baseline runs failed the DOM limits and retained the previous vertical offset on the second wide Query page. In baseline run 1 a pointer click during a dialog animation missed the close control. The harness now waits for the animation before hit testing. In run 2 the app failed while opening the second database, before preview. Those runs have incomplete storage measurements.
- The run 2 failure included `Unexpected error reading xFileSize() result` and SQLite result code `-1`, followed by a rollback error. The same archive was created successfully in ten clean profiles without the extension. This control isolates file creation and omits earlier panel load. The cause remains open. Keep this as a storage reliability risk and collect OPFS worker timing on recurrence.
- Scope is one desktop engine and this npm version. There is no endurance, low-memory, older-library or cross-browser qualification here. Browser find-in-page and text selection only see mounted rows on windowed grids. SQL and the panel filters still search the underlying data within their documented limits.
