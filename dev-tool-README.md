# web-sqlite-js Developer Tools Integration Guide

## Table of Contents

1. [Overview](#overview)
2. [Quick Start](#quick-start)
3. [Global Namespace API](#global-namespace-api)
4. [Database Operations](#database-operations)
5. [Schema Introspection](#schema-introspection)
6. [Logging and Debugging](#logging-and-debugging)
7. [Release Management](#release-management)
8. [Browser Requirements](#browser-requirements)
9. [TypeScript Types](#typescript-types)
10. [Error Handling](#error-handling)

---

## Overview

**web-sqlite-js** is a browser-based SQLite library that provides a full-featured SQL database running entirely in the browser using WebAssembly. It's designed for offline-first applications, progressive web apps (PWAs), and data-intensive browser tools.

### Key Features

- **Full SQLite Engine**: Compiled to WebAssembly for near-native performance
- **Persistent Storage**: OPFS (Origin Private File System) for robust storage
- **Non-blocking Architecture**: All operations run in a Web Worker
- **Type-Safe API**: Full TypeScript support
- **Release Versioning**: Built-in migration system for schema evolution
- **Global Namespace**: Direct database access via `window.sqlite[dbName]`

### Architecture

```mermaid
graph TB
    subgraph "Main Thread"
        App[User Application]
        GlobalNS[window.sqlite]
        Registry[Database Registry]
        LogDisp[Log Dispatcher]
        MainAPI[openDB/close API]
    end

    subgraph "Worker Thread"
        Bridge[Worker Bridge]
        Mutex[Mutex Queue]
        Worker[SQLite WASM]
    end

    subgraph "Storage"
        OPFS[OPFS File System]
        MetaDB[Metadata DB]
    end

    App -->|openDB| MainAPI
    MainAPI -->|register| Registry
    Registry -->|publish| GlobalNS
    Bridge -->|enqueue| Mutex
    Mutex -->|execute| Worker
    Worker -->|query| OPFS
    Worker -->|version check| MetaDB

    style GlobalNS fill:#9f9,stroke:#333,stroke-width:2px
```

---

## Quick Start

[Web SQLite DevTools 2.0.0-beta.5](README.md#load-the-extension) adds **Tables**, **Query**, **Log**, **Migrations** and **OPFS** to the SQLite panel. **Settings → About** reports the extension version. The panel footer shows the page's library and SQLite versions when the connection exposes them. Change the light or dark theme in **Settings** or the sidebar.

From this checkout, run `./start-chromuim.sh` after installing dependencies. If Chromium reuses the running profile, reload the extension in `chrome://extensions`, then close and reopen DevTools. Opening **SQLite** tries to restore a missing page connection once. If the connection is still missing, check site access and reload the inspected page.

The [Playground](https://web-sqlite-js.wuchuheng.com/#playground) runs `web-sqlite-js@2.4.0-beta.1`. Choose **Try it live** and look for `window.sqlite["local-demo"]`. To run this version in your own test app, use `npm install --save-exact web-sqlite-js@2.4.0-beta.1`. Review the [OPFS storage change](#opfs-structure) before upgrading.

Read the current window's connections in the console or through DevTools. Both `openDB("users")` and `openDB("users.sqlite3")` use the key `users`. Only one of them can be open at a time in the same window. Each iframe has its own collection.

```js
const db = window.sqlite?.["users"];
if (db) console.table(await db.query("SELECT 1 AS ok"));
```

Each snapshot is read-only. Its values are the actual application connections, so SQL writes and calls to `close()` affect the application. To see later changes, read `window.sqlite` again. Listeners can subscribe before the first import.

| Event on `window`   | When it fires                                             | What to read                                     |
| ------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| `web-sqlite:ready`  | Once when the collection becomes available, even if empty | `Object.keys(window.sqlite)`                     |
| `web-sqlite:opened` | After a successful open                                   | `window.sqlite[event.detail.dbName]`             |
| `web-sqlite:closed` | After a successful close                                  | `event.detail.dbName` identifies the removed key |

Install the listeners first and take one initial snapshot. Past events are never replayed. A failed open or close produces no lifecycle event. Unloading the page does not guarantee a final close notification.

```js
function watchDatabases(onNames) {
  function sync() {
    if (window.sqlite) onNames(Object.keys(window.sqlite));
  }

  window.addEventListener("web-sqlite:ready", sync);
  window.addEventListener("web-sqlite:opened", sync);
  window.addEventListener("web-sqlite:closed", sync);
  sync();

  return () => {
    window.removeEventListener("web-sqlite:ready", sync);
    window.removeEventListener("web-sqlite:opened", sync);
    window.removeEventListener("web-sqlite:closed", sync);
  };
}

const stop = watchDatabases(console.log);
// Call stop() when your view unmounts.
```

If another script already owns `window.sqlite`, the library leaves it untouched and skips these events. The legacy `window.__web_sqlite.databases["users.sqlite3"].db` and `onDatabaseChange` interface remain available.

## Global Namespace API

### Legacy `window.__web_sqlite`

Older releases use suffixed filenames and return records with release metadata. Subscribe only once when both APIs exist. Keep the original filename for legacy lookups. A legacy-only library loaded after the observer may require reopening the panel.

**Type Definition**:

```typescript
interface Window {
  readonly __web_sqlite: {
    /**
     * Map of currently opened database records
     * Key: normalized database name (e.g., "myapp.sqlite3")
     * Value: Database record with SQL mappings and DB interface
     */
    readonly databases: Record<
      string,
      {
        migrationSQL: Map<string, string>; // Version → migration SQL
        seedSQL: Map<string, string>; // Version → seed SQL
        db: DBInterface; // Database instance
      }
    >;

    /**
     * Subscribe to database open/close events
     * @returns Unsubscribe function
     */
    onDatabaseChange(
      callback: (event: {
        action: "opened" | "closed";
        dbName: string;
        databases: string[];
      }) => void,
    ): () => void;
  };
}
```

### Properties

| Property           | Type                             | Description                                |
| ------------------ | -------------------------------- | ------------------------------------------ |
| `databases`        | `Record<string, DatabaseRecord>` | Map of opened database records (read-only) |
| `onDatabaseChange` | `(callback) => () => void`       | Subscribe to database lifecycle events     |

### DatabaseRecord Structure

```typescript
interface DatabaseRecord {
  /** Map of version → migration SQL */
  migrationSQL: Map<string, string>;

  /** Map of version → seed SQL */
  seedSQL: Map<string, string>;

  /** Database interface instance */
  db: DBInterface;
}
```

---

## Database Operations

### Query (SELECT)

```typescript
const db = window.sqlite?.["myapp"];
if (!db) throw new Error("Open myapp first");

// Basic query
const users = await db.query("SELECT * FROM users");

// With parameters (positional)
const user = await db.query("SELECT * FROM users WHERE id = ?", [1]);

// With parameters (named)
const users = await db.query("SELECT * FROM users WHERE name LIKE $pattern", {
  $pattern: "%Alice%",
});

// With TypeScript type
interface User {
  id: number;
  name: string;
  email: string;
}
const typedUsers = await db.query<User>("SELECT id, name, email FROM users");
```

### Execute (INSERT, UPDATE, DELETE, DDL)

```typescript
// Insert with result
const result = await db.exec("INSERT INTO users (name, email) VALUES (?, ?)", [
  "Alice",
  "alice@example.com",
]);
console.log("Inserted row ID:", result.lastInsertRowid);
console.log("Rows affected:", result.changes);

// Update
await db.exec("UPDATE users SET email = ? WHERE id = ?", ["new@email.com", 1]);

// Delete
await db.exec("DELETE FROM users WHERE id = ?", [1]);

// DDL (CREATE TABLE, etc.)
await db.exec(`
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    authorId INTEGER,
    FOREIGN KEY (authorId) REFERENCES users(id)
  )
`);
```

### Transaction

```typescript
// All-or-nothing transaction
const result = await db.transaction(async (tx) => {
  await tx.exec("INSERT INTO users (name, email) VALUES (?, ?)", [
    "Bob",
    "bob@example.com",
  ]);

  const userId = /* Get last insert ID */ 1;

  await tx.exec("INSERT INTO posts (title, authorId) VALUES (?, ?)", [
    "Hello World",
    userId,
  ]);

  return { success: true, userId };
});

// Automatic rollback on error
try {
  await db.transaction(async (tx) => {
    await tx.exec("INSERT INTO users ...");
    throw new Error("Validation failed"); // Triggers ROLLBACK
  });
} catch (error) {
  console.log("Transaction rolled back:", error.message);
}
```

### Close Database

```typescript
// Close database and release resources
await db.close();

// The next window.sqlite snapshot no longer contains myapp.
```

---

## Schema Introspection

### Get All Tables

```typescript
const tables = await db.query(`
  SELECT name FROM sqlite_master
  WHERE type='table'
  ORDER BY name
`);
console.log("Tables:", tables);
```

### Get Table Schema

```typescript
const schema = await db.query(`
  PRAGMA table_info(users)
`);
// Returns: {cid: number, name: string, type: string, notnull: number, dflt_value: any, pk: number}[]
```

### Get Indexes

```typescript
const indexes = await db.query(`
  SELECT * FROM sqlite_master
  WHERE type='index'
  AND tbl_name='users'
`);
```

### Get Foreign Keys

```typescript
const foreignKeys = await db.query(`
  PRAGMA foreign_key_list(users)
`);
```

### Get All SQL for Table

```typescript
const tableSQL = await db.query(`
  SELECT sql FROM sqlite_master
  WHERE type='table'
  AND name='users'
`);
console.log("CREATE TABLE SQL:", tableSQL[0].sql);
```

### Access Release SQL

```typescript
const dbRecord = window.__web_sqlite.databases["myapp.sqlite3"];

// Get all migration SQL versions
console.log("Available versions:", Array.from(dbRecord.migrationSQL.keys()));

// Get migration SQL for specific version
const migration = dbRecord.migrationSQL.get("1.0.0");
console.log("Migration SQL:", migration);

// Get seed SQL for specific version
const seed = dbRecord.seedSQL.get("1.0.0");
console.log("Seed SQL:", seed);
```

---

## Logging and Debugging

### Structured Logging API

```typescript
const db = window.sqlite?.["myapp"];
if (!db) throw new Error("Open myapp first");

// Subscribe to log events
const unsubscribe = db.onLog((log) => {
  console.log(`[${log.level}]`, log.data);
});

// Log entry format
interface LogEntry {
  level: "info" | "debug" | "error";
  data: unknown;
}

// Examples of log data:
// SQL execution: {sql: "SELECT * FROM users", duration: 0.28, bind: []}
// Transaction: {action: "commit", sql: "COMMIT"}
// Error: {error: "SQLITE_CONSTRAINT: UNIQUE constraint failed", sql: "..."}
// Application: {action: "open", dbName: "myapp.sqlite3"}

// Unsubscribe later
unsubscribe();
```

### Filter by Log Level

```typescript
db.onLog((log) => {
  if (log.level === "error") {
    // Send to error tracking
    errorTracker.capture(log.data);
  } else if (log.level === "debug") {
    // Log SQL execution details
    console.log("SQL:", log.data.sql, "Duration:", log.data.duration);
  }
});
```

---

## Release Management

### Get Release History

In **Migrations**, select a history entry to inspect its original **SQL**, optional seed or **Config**. The **Current** marker identifies the active version. **Preview data** opens a read-only copy of the selected file without switching the application to it.

```typescript
const db = window.sqlite?.["local-demo"];
if (!db) throw new Error("Choose Try it live first");
console.log(await db.devTool.getInfo());
console.table(await db.devTool.getReleases());
```

### Dev Tooling

In **Migrations**, open the **Development tools** wrench. **New version** and **Roll back** require a review and confirmation. **Seed preview** runs only the supplied SQL on a temporary copy of the active version. It skips any draft migration. The following example uses the corresponding library methods.

```typescript
const db = window.sqlite?.["local-demo"];
if (!db) throw new Error("Choose Try it live first");
const { version } = await db.devTool.getInfo();
if (version !== "0.0.0") throw new Error("Use a fresh practice database");

// Test seed SQL on a temporary copy of the current version.
await db.devTool.previewSeed(
  "UPDATE users SET username = 'Preview' WHERE id = 1",
);

// Create a persistent dev copy and switch the app to it.
await db.devTool.release(
  {
    version: "0.0.1",
    migrationSQL: "ALTER TABLE users ADD COLUMN age INTEGER",
    seedSQL: "UPDATE users SET age = 25 WHERE age IS NULL",
  },
  version,
);
```

Seed preview discards the copy after each run. Creating a dev version persists it across reloads. To discard the example dev version and its data, call `await db.devTool.rollback("0.0.0", "0.0.1")`. A rollback can only remove dev versions above the latest formal release. Both operations accept the expected current version to detect stale confirmations.

---

## Browser Requirements

### Supported Browsers

- **Chrome/Edge**: 86+ (Full OPFS + SharedArrayBuffer support)
- **Opera**: 72+
- **Firefox/Safari**: Partial support (OPFS available, SharedArrayBuffer requires COOP/COEP headers)

### HTTP Headers Requirement

**SharedArrayBuffer** requires COOP/COEP headers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

**Verification**: Open browser console and check:

```javascript
// Check if SharedArrayBuffer is available
if (typeof SharedArrayBuffer !== "undefined") {
  console.log("SharedArrayBuffer is enabled");
} else {
  console.error("COOP/COEP headers not configured");
}
```

### OPFS Support Check

```javascript
// Check if OPFS is available
if ("storage" in navigator && "getDirectory" in navigator.storage) {
  console.log("OPFS is supported");
} else {
  console.error("OPFS not supported in this browser");
}
```

---

## TypeScript Types

### DBInterface

```typescript
interface DBInterface {
  exec(sql: string, params?: SQLParams): Promise<ExecResult>;
  query<T = unknown>(sql: string, params?: SQLParams): Promise<T[]>;
  transaction<T>(
    fn: (tx: Pick<DBInterface, "exec" | "query">) => Promise<T>,
  ): Promise<T>;
  close(): Promise<void>;
  onLog(callback: (log: LogEntry) => void): () => void;
  onChange(callback: () => void): () => void;
  devTool: DevTool;
}

type SQLParams = SqlValue[] | Record<string, SqlValue>;

type SqlValue =
  | null
  | number
  | string
  | boolean
  | bigint
  | Uint8Array
  | ArrayBuffer;

type ExecResult = {
  changes?: number | bigint;
  lastInsertRowid?: number | bigint;
};

type LogEntry = {
  level: "info" | "debug" | "error";
  data: unknown;
};

type DevTool = {
  execute(sql: string, params?: SQLParams): Promise<InspectionResult>;
  getInfo(): Promise<DatabaseInfo>;
  getReleases(): Promise<ReleaseInfo[]>;
  previewSeed(sql: string): Promise<void>;
  release(input: ReleaseConfig, expectedVersion?: string): Promise<void>;
  rollback(version: string, expectedVersion?: string): Promise<void>;
};
```

### DatabaseRecord

```typescript
interface DatabaseRecord {
  migrationSQL: Map<string, string>; // Version → migration SQL
  seedSQL: Map<string, string>; // Version → seed SQL
  db: DBInterface; // Database instance
}
```

---

## Error Handling

### Common Errors

| Error                                              | Cause                                        | Solution                             |
| -------------------------------------------------- | -------------------------------------------- | ------------------------------------ |
| `[web-sqlite-js] SharedArrayBuffer is not enabled` | COOP/COEP headers not configured             | Configure HTTP headers               |
| `Database is already open`                         | Attempting to open same database twice       | Close existing or use different name |
| `SQLITE_CONSTRAINT: UNIQUE constraint failed`      | Duplicate value in UNIQUE column             | Handle duplicates in application     |
| `no such table: users`                             | Table doesn't exist or migration not applied | Check table name or run migration    |
| `near "SELECT": syntax error`                      | SQL syntax error                             | Fix SQL syntax                       |

### Error Handling Pattern

```typescript
try {
  const users = await db.query("SELECT * FROM users");
} catch (error) {
  if (error.message.includes("no such table")) {
    console.error("Table doesn't exist - run migrations");
  } else if (error.message.includes("SQLITE_CONSTRAINT")) {
    console.error("Constraint violation:", error.message);
  } else {
    console.error("Database error:", error);
  }
}
```

---

## OPFS Structure

The published `2.4.0-beta.1` library keeps metadata separate from data files. After creating the example dev version above, the Playground's practice database looks like this.

```text
local-demo/
├── metadata.sqlite3
└── versions/
    ├── 0.0.0.sqlite3
    └── 0.0.1.dev.sqlite3
```

The initial version `0.0.0` is reserved. Use strictly increasing `x.y.z` versions without leading zeros. Formal releases use `versions/<version>.sqlite3`. To locate the active file, read `SELECT file FROM pragma_database_list WHERE name = 'main'`. The `filename` from `getInfo()` identifies the directory.

In **OPFS**, the active file is labeled **Current** and the metadata file **System**. Open a SQLite file up to **32 MiB** to browse its tables, run read-only SQL and see a separate log for that preview. Download larger files for local inspection.

**Pause writes before downloading.** A concurrent write can leave a download incomplete. **Export** saves the active database. **Download** beside a file saves that specific file.

Back up your application data before upgrading. Earlier `2.3.1` and `2.4.0-beta.0` pages use `local-demo.sqlite3/default.sqlite3` and `local-demo.sqlite3/release.sqlite3`. The extension recognizes both layouts. The new library does not migrate the old files.

---

## Performance Characteristics

| Operation           | Typical Latency | Notes                          |
| ------------------- | --------------- | ------------------------------ |
| openDB (first time) | 50-100ms        | Includes WASM initialization   |
| openDB (subsequent) | 10-50ms         | Depends on pending migrations  |
| exec                | 0.2-0.5ms       | Simple INSERT/UPDATE           |
| query               | 0.2-0.5ms       | Simple SELECT                  |
| transaction         | 0.5-2ms         | Depends on operations count    |
| devTool.release     | 50-100ms        | Includes DB copy and migration |
| devTool.rollback    | 10-50ms         | Directory removal and cleanup  |
| Global DB access    | 0ms             | Direct reference, no overhead  |

---

## Additional Resources

- **NPM Package**: [web-sqlite-js](https://www.npmjs.com/package/web-sqlite-js)
- **Documentation**: https://web-sqlite-js.wuchuheng.com
- **Repository**: https://github.com/wuchuheng/web-sqlite-js
- **Internal Docs**: `agent-docs/` directory in repository

---

## Quick Reference Card

```javascript
const db = window.sqlite?.["myapp"];
if (!db) throw new Error("Open myapp first");

// === Query ===
await db.query("SELECT * FROM users WHERE id = ?", [1]);

// === Execute ===
await db.exec("INSERT INTO users (name) VALUES (?)", ["Alice"]);

// === Transaction ===
await db.transaction(async (tx) => {
  await tx.exec("INSERT ...");
  await tx.query("SELECT ...");
});

// === Logs ===
db.onLog((log) => console.log(`[${log.level}]`, log.data));

// === Events ===
const onClose = (event) => console.log(event.detail.dbName);
window.addEventListener("web-sqlite:closed", onClose);
// Later, window.removeEventListener("web-sqlite:closed", onClose);

// === Schema ===
await db.query("SELECT name FROM sqlite_master WHERE type='table'");
await db.query("PRAGMA table_info(users)");

// === Dev tools ===
console.log(await db.devTool.getInfo());
console.table(await db.devTool.getReleases());
```

---

**Maintainer**: wuchuheng <root@wuchuheng.com>
**Extension license** [MIT + NO CLAUDE (MITNC-1.0)](https://github.com/wuchuheng/web-sqlite-js-devtools/blob/main/LICENSE)
**Homepage**: https://web-sqlite-js.wuchuheng.com
