# DevTools scale and storage charter

## Goal and sequence

Keep the native panel usable with real SQLite data, preserve the document and connection identity for every action, and bound the work that reaches the DOM. Use the current cream, mint and green theme, dark theme variables, familiar toolbar icons and labelled, keyboard-accessible actions. Destructive actions require review. Keep the local extension version selected in the checkout.

1. Stabilize OPFS and add the library File export, snapshot cursors and cancellable inspection. Rebuild the real library and test its installed tarball as the application dependency.
2. Integrate [Query and Log](06-query-and-log.md) and [Tables and Migrations](07-tables-and-diff.md). Integrate the library export into the masthead. Keep source file download separate.
3. Exercise real Chromium, preserve measurements and compare against the last 100,000-row run. Fix failures and rerun. Public release depends on completed storage and endurance checks.

## Boundaries

- Run SQL stays on the app connection. One-shot scripts must never be retried. Offer Stream rows for single read-only queries, and Explain for a single plan. Use an AbortController and a per-run nonce allocated before dispatch. Execute in the selected document only. Resolve the exact database instance. Keep per-run state separate across databases and panels. Clean up after completion, abort, errors, replacement or unmount. Expire abandoned cursors. No polling for discovery.
- Share type-preserving SQL transport for NULL, blobs and big integers. Read batches on demand from the cursor and keep a bounded decoded cache. Export the same result. A stopped or truncated result must be visibly identified. The regular query limit on old versions remains explicit.
- The active Export control uses the public `db.export()` File when available. Trigger the download inside the page to avoid transporting a full file to DevTools. Fall back only on absent capability. Preserve download of selected files with their physical names.
- Read OPFS snapshots from the selected directory only. Capture one File inside the isolated world. Never concatenate a full base64 payload across the Chrome bridge. Read a bounded range per request, preserve the File identity, then release the page reference. Large files use a worker-only, immutable read-only SQLite VFS with bounded random reads from a browser-managed Blob. The initial capture still requires a full transfer. Close the worker on dismissal, change or failure. Keep the 8 MiB, 1,000-row and 3 s query safeguards. Do not allow writes or arbitrary ATTACH. Show progress for slow copies.
- Reuse a COUNT only for the same database, table, filter and revision on builds with reliable invalidation. Paging and sorting can share totals. Refresh and changes invalidate them. Keep query text and parameters separate. Table writes must validate the selection and original row in a single transaction.

## Review findings

A File reference can become invalid on a concurrent write. Fail the preview and offer Retry instead of combining ranges from different file versions. An unbounded SQL result still needs space for cached results and downloads even with virtual scrolling. Surface storage errors and label partial output. Reading a large database into two contiguous WASM buffers defeats the original memory goal. Use a random-read worker for large previews. A Stop action that merely times out in the panel leaves SQL running. The library must acknowledge interruption. Treat unknown write outcomes as uncertain. No automatic replay.

## Verification matrix

Use the shipped panel and a fresh profile for each independent comparison. Record the exact library, Chromium, viewport, errors and timings. Test 100k rows, wide and deep scrolling, CSV/JSON and SQLite downloads, Stop before first row and mid-stream, indexed and scanning plans, concurrency, quoted identifiers, stale edits, release and rollback, file limits and read-only recovery. Exercise 1M and 10M rows, 500 and 1,000 columns, 10 and 50 databases, 1,000 tables, 100k events, 10/50/100 MiB BLOBs, 100 migrations, 100 reloads, 1,000 open/close cycles, CPU and heap pressure and an eight-hour soak. Track percentiles only for sufficiently repeated operations. Distinguish actual elapsed endurance time from shorter smoke runs. Log limits, partial coverage and regressions explicitly.

## Follow-up for large catalogs

The Chromium run on 2026-12-27 at 19:15 UTC counted 2,002 sidebar links and inventory rows across databases during the 1,000-table case. The longest task took 292 ms and the largest frame gap was 296 ms. The panel still contained 8,276 elements after opening the last table. Both lists built every row and the hidden desktop picker duplicated the entire catalog.

Page each category independently in the tree and inventory. Filter the complete schema first, keep the exact category count and render at most 100 entries per category per list, including SQL highlighting. Show a range and native Previous and Next buttons only for longer lists. Keep names, titles, routes, row counts and keyboard activation intact. Reset paging for a new search, reveal the selected object when clearing it and clamp the page if the schema shrinks. Mount the native object picker only in narrow or collapsed layouts.

### Self-review and acceptance

These limits apply to rendering. Schema reads and name matching still cover every object. A visible compact picker retains the complete native list for direct selection. Recheck both pagers, focus at either end, an exact 100-entry category, a partial final page, and a search for the last table followed by clearing the search. Confirm the selected table retains its route and rows. Count object buttons separately from paging controls and record the new task and frame timings.

## Review after oversized values

A 10 MiB value exceeded SQLite's 8 MiB preview limit even when SQL used substr before hex. Keep the guard for interactive SQL. Show byte counts in Data and exclude binary values from text filters. Use SQLite length on the stored column and keep the original name. Include generated columns and omit hidden virtual-table fields. Verify that the preview returns the ID and full length without copying the value across worlds. Verify the actual bytes in an independently opened download. A failed preview must still accept a subsequent small query.

## Review after an xSync timeout

At 19:35:59 UTC the low-memory fixture reported a terminal OPFS xSync timeout at 3,000 ms before the panel scenarios began. The cause of the delayed result is unknown. Keep this observed failure. Do not extend the deadline to obtain a passing run or retry an unconfirmed write.

In a fresh browser with no extension, commit an initial row and keep a second database open. In the test's own proxy worker only, delay the next flush beyond the deadline. The request must reject with the operation name and the affected connection must leave discovery. Verify the sibling, reopen, run integrity_check and verify the previous commit. An interrupted change must appear at most once. Apply a different change to verify recovery. End the temporary profile. The deliberate delay exercises failure handling separately from the natural timeout.
