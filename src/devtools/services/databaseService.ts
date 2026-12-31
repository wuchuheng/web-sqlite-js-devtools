import {
  inspectedWindowBridge,
  StaleDocumentError,
} from "../bridge/inspectedWindow";
import type {
  DBInterface,
  ConsoleResult,
  DatabaseInfo,
  ReleaseInfo,
  ReleaseConfig,
  SQLParams,
  SqlValue,
} from "../../types/DB";
import type { DatabaseTarget } from "@/shared/messages";
import {
  currentSelection,
  receiveChange,
  selectedRevision,
} from "./inspectionSession";

export type {
  ConsoleResult,
  DatabaseInfo,
  ReleaseInfo,
  ReleaseConfig,
  SQLParams,
  SqlValue,
};

export type SchemaObject = {
  name: string;
  type: "table" | "view" | "index" | "trigger";
  tableName: string;
  sql: string | null;
  /** Virtual and shadow tables can change through writes to another table. */
  indirect?: number;
};

export type DatabaseOverview = {
  version: string | null;
  objects: SchemaObject[];
  counts: Record<string, number>;
};

export type ServiceResponse<T> = {
  success: boolean;
  data?: T;
  error?: string;
  stale?: boolean;
  unsupported?: boolean;
};

/**
 * Column information from PRAGMA table_xinfo
 */
export type ColumnInfo = {
  cid: number; // Column ID (0-indexed)
  name: string; // Column name
  type: string; // Declared type (INTEGER, TEXT, etc.)
  notnull: number; // 1 if NOT NULL, 0 otherwise
  dflt_value: SqlValue | undefined; // Default value (null if none)
  pk: number; // 1 if PRIMARY KEY, 0 otherwise
  hidden: number;
};

/**
 * Table schema with columns and DDL
 */
export type TableSchema = {
  stamp?: {
    file: string;
    schemaVersion: number;
    kind: string;
    canWrite: boolean;
  };
  columns: ColumnInfo[];
  ddl: string; // Complete CREATE TABLE SQL
};

/**
 * Query result with pagination metadata
 */
export type QueryResult = {
  rows: Array<Record<string, SqlValue>>; // Row data
  total: number; // Total row count (for pagination)
  columns: string[]; // Column names from first row
};

/**
 * Execution result from write operations
 */
export type ExecResult = {
  lastInsertRowid: number | bigint;
  changes: number | bigint;
};

/**
 * Dev release result with dev version identifier
 */
export type DevReleaseResult = {
  devVersion: string;
};

/**
 * Rollback result with current version
 */
export type RollbackResult = {
  currentVersion: string;
};

/**
 * Database version result
 */
export type DbVersionResult = {
  version: string;
};

// ============================================================================
// OPFS FILE BROWSER TYPES
// ============================================================================

/**
 * OPFS file entry with metadata (F-012 enhanced)
 */
export type OpfsFileEntry = {
  name: string; // File or directory name
  path: string; // Full path from root
  type: "file" | "directory"; // Entry type
  size: number; // File size in bytes (0 for directories)
  sizeFormatted: string; // Human-readable size (e.g., "1.5 KB")
  lastModified?: number; // Timestamp (optional, browser support varies)
  fileType?: string;
  purpose?:
    | "Current data"
    | "Version history"
    | "Development copy"
    | "Data file";
  itemCount?: {
    // NEW: Child counts for directories (F-012)
    files: number;
    directories: number;
  };
};

/**
 * OPFS download result with blob URL
 */
export type OpfsDownloadResult = {
  filename: string; // Extracted filename
};

type Target = DatabaseTarget | null | undefined;
type Command =
  | { type: "objects" }
  | { type: "overview"; includeObjects: boolean }
  | { type: "counts"; tables: string[] }
  | { type: "storage" }
  | { type: "summary" }
  | { type: "completions" }
  | { type: "console"; sql: string }
  | { type: "info"; requireSeedPreview?: boolean }
  | { type: "releases" }
  | { type: "preview"; sql: string }
  | { type: "tables" }
  | { type: "schema"; tableName: string }
  | {
      type: "rows";
      sql: string;
      limit: number;
      offset: number;
      knownTotal?: number;
      params?: SQLParams;
    }
  | { type: "exec"; sql: string; params?: SQLParams }
  | { type: "release"; config: ReleaseConfig; expectedVersion?: string }
  | { type: "rollback"; version: string; expectedVersion?: string }
  | { type: "version" };

type Results = {
  overview: DatabaseOverview;
  counts: DatabaseOverview["counts"];
  objects: SchemaObject[];
  storage: {
    directory: string;
    /** Relative to the selected database directory, including versions/ when present. */
    activeFile: string;
    metadataFile: "metadata.sqlite3" | "release.sqlite3";
  };
  summary: Results["storage"] & { size?: number };
  completions: Record<string, string[]>;
  console: ConsoleResult;
  info: DatabaseInfo;
  releases: ReleaseInfo[];
  preview: void;
  tables: string[];
  schema: TableSchema;
  rows: QueryResult;
  exec: ExecResult;
  release: DevReleaseResult;
  rollback: RollbackResult;
  version: DbVersionResult;
};

// Chrome serializes this function without its surrounding module scope.
export async function inspectDatabase(
  target: DatabaseTarget,
  encoded: string,
): Promise<ServiceResponse<string>> {
  const command: Command = JSON.parse(encoded, (_, value) => {
    const marker = value?.$sqlite;
    if (Array.isArray(marker) && marker[0] === "int") {
      return BigInt(marker[1]);
    }
    if (Array.isArray(marker) && marker[0] === "blob") {
      return Uint8Array.from(marker[1]);
    }
    return value;
  });
  const resolve = () => {
    const registry = window as unknown as Record<
      symbol,
      (name: string, id: string) => DBInterface | undefined
    >;
    return registry[Symbol.for("web-sqlite-devtools.resolve")]?.(
      target.name,
      target.instanceId,
    );
  };
  const stale = {
    success: false,
    stale: true,
    error: "The selected database is no longer available.",
  };

  const db = resolve();
  if (!db) {
    return stale;
  }
  const auto = { role: "devTool" };
  // Chrome serializes executeScript arguments and results as JSON. Tag only
  // values SQLite never returns as native JSON, preserving arbitrary column names.
  const ok = <T>(data: T) => {
    if (resolve() !== db) {
      return stale;
    }
    const encoded = JSON.stringify(data, (_, v) => {
      if (typeof v === "bigint") {
        return { $sqlite: ["int", String(v)] };
      }
      if (v instanceof Uint8Array) {
        return { $sqlite: ["blob", Array.from(v)] };
      }
      return v;
    });
    return { success: true, data: encoded };
  };
  const query = async (sql: string, params?: SQLParams) => {
    if (resolve() !== db) {
      throw new Error(stale.error);
    }
    if (db.devTool?.execute) {
      const result = await db.devTool.execute(sql, params, auto);
      if (result.truncated) {
        throw new Error("Too many schema entries for this view.");
      }
      return result.rows.map((row) =>
        Object.fromEntries(
          result.columns.map((key, index) => [key, row[index]]),
        ),
      ) as Record<string, unknown>[];
    }
    return db.query<Record<string, unknown>>(sql, params, auto);
  };

  const countTables = async (tables: string[]) => {
    const counts: Record<string, number> = Object.create(null);
    // Avoid a separate round trip per table and expensive scans of large catalogs.
    if (tables.length && tables.length <= 32) {
      const sql = tables
        .map(
          (name) =>
            'SELECT count(*) AS n FROM main."'
            + name.replaceAll('"', '""')
            + '"',
        )
        .join(" UNION ALL ");
      try {
        const rows = await query(sql);
        tables.forEach((name, i) => {
          if (Number.isSafeInteger(rows[i]?.n)) {
            counts[name] = Number(rows[i].n);
          }
        });
      } catch {
        // A virtual table may require a module that is unavailable on this connection.
      }
    }
    return counts;
  };

  try {
    switch (command.type) {
      case "counts":
        return ok(await countTables(command.tables));
      case "console": {
        if (db.devTool?.execute) {
          return ok(await db.devTool.execute(command.sql));
        }
        // On 2.3.1 query() already executes scripts, including writes. Never retry as exec().
        const start = performance.now();
        const result = await db.query<Record<string, SqlValue>>(command.sql);
        const columns = Object.keys(result[0] ?? {});
        return ok({
          columns,
          rows: result
            .slice(0, 10000)
            .map((row) => columns.map((key) => row[key])),
          duration: performance.now() - start,
          truncated: result.length > 10000,
        });
      }
      case "summary":
      case "storage": {
        const [main] = await query(
          "SELECT file FROM pragma_database_list WHERE name = 'main'",
        );
        const file = main?.file;
        const parts =
          typeof file === "string" ? file.replace(/^\//, "").split("/") : [];
        const [directory, first, second] = parts;
        const versionFile =
          /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}(?:\.dev)?\.sqlite3$/;
        let storage: Results["storage"];
        // Inspect the actual main file. A short database name itself can end in .sqlite3.
        if (
          parts.length === 3
          && directory
          && directory !== "."
          && directory !== ".."
          && directory === target.name
          && first === "versions"
          && versionFile.test(second)
        ) {
          storage = {
            directory,
            activeFile: `versions/${second}`,
            metadataFile: "metadata.sqlite3",
          };
        }
        // Published 2.3.1 and 2.4.0-beta.0 use a flat directory with a suffix.
        else if (
          parts.length === 2
          && directory.endsWith(".sqlite3")
          && directory.slice(0, -".sqlite3".length).trim() === target.name
          && (first === "default.sqlite3" || versionFile.test(first))
        ) {
          storage = {
            directory,
            activeFile: first,
            metadataFile: "release.sqlite3",
          };
        } else {
          throw new Error(
            "The active database has no Web SQLite directory in OPFS.",
          );
        }
        if (command.type === "summary") {
          try {
            const root = await navigator.storage.getDirectory();
            const base = await root.getDirectoryHandle(directory);
            const dir = second ? await base.getDirectoryHandle(first) : base;
            const handle = await dir.getFileHandle(second ?? first);
            return ok({ ...storage, size: (await handle.getFile()).size });
          } catch {
            // A locked file can still report its version.
          }
        }
        return ok(storage);
      }
      case "overview":
      case "objects": {
        if (command.type === "overview" && !command.includeObjects) {
          return ok({
            version: (await db.devTool?.getInfo?.(auto))?.version ?? null,
            objects: [],
            counts: {},
          });
        }
        const objects = await query(
          `SELECT type, name, tbl_name AS tableName, sql,
             name IN (SELECT name FROM pragma_table_list
                      WHERE schema='main' AND type IN ('virtual','shadow')) AS indirect
           FROM main.sqlite_schema WHERE name NOT GLOB 'sqlite_*'
           ORDER BY type, name COLLATE NOCASE`,
        );
        if (command.type === "objects") {
          return ok(objects);
        }
        const version = (await db.devTool?.getInfo?.(auto))?.version ?? null;
        const tables = objects
          .filter((o) => o.type === "table" && typeof o.name === "string")
          .map((o) => String(o.name));
        const counts = await countTables(tables);
        return ok({ objects, version, counts });
      }
      case "completions": {
        const rows = await query(
          "SELECT s.name AS tbl, p.name AS col FROM sqlite_schema AS s JOIN pragma_table_xinfo(s.name) AS p WHERE s.type IN ('table','view') AND s.name NOT GLOB 'sqlite_*' ORDER BY s.name, p.cid",
        );
        const schema: Record<string, string[]> = Object.create(null);
        for (const row of rows) {
          (schema[String(row.tbl)] ??= []).push(String(row.col));
        }
        return ok(schema);
      }
      case "info":
        if (
          typeof db.devTool?.getInfo !== "function"
          || (command.requireSeedPreview
            && typeof db.devTool.previewSeed !== "function")
        ) {
          return { success: false, unsupported: true };
        }
        return ok(await db.devTool.getInfo(auto));
      case "releases":
        if (typeof db.devTool?.getReleases !== "function") {
          return { success: false, unsupported: true };
        }
        return ok(await db.devTool.getReleases(auto));
      case "preview":
        if (typeof db.devTool?.previewSeed !== "function") {
          return { success: false, unsupported: true };
        }
        await db.devTool.previewSeed(command.sql);
        return ok(null);
      case "tables": {
        let rows: Record<string, unknown>[];
        try {
          rows = await query("PRAGMA table_list");
        } catch {
          rows = await query(
            "SELECT name, type FROM sqlite_master WHERE type='table'",
          );
        }
        const tables = new Set<string>();
        for (const row of rows) {
          const name = String(row.name ?? row.tbl_name ?? "");
          if (
            typeof row.type === "string"
            && row.type.toLowerCase() !== "table"
          ) {
            continue;
          }
          if (name && !name.startsWith("sqlite_")) {
            tables.add(name);
          }
        }
        return ok(Array.from(tables).sort((a, b) => a.localeCompare(b)));
      }
      case "schema": {
        const tblName = command.tableName;
        const escapeIdentifier = (identifier: string): string => {
          return `"${identifier.replace(/"/g, '""')}"`;
        };
        const pragmaSql = `PRAGMA main.table_xinfo(${escapeIdentifier(tblName)})`;
        const columnRows = await query(pragmaSql);

        // Normalize to ColumnInfo format
        const columns: ColumnInfo[] = columnRows.map(
          (row: Record<string, unknown>) => ({
            cid: Number(row.cid ?? 0),
            name: String(row.name ?? ""),
            type: String(row.type ?? ""),
            notnull: Number(row.notnull ?? 0),
            dflt_value: row.dflt_value as SqlValue | undefined,
            pk: Number(row.pk ?? 0),
            hidden: Number(row.hidden ?? 0),
          }),
        );

        const ddlRows = await query(
          "SELECT sql FROM main.sqlite_schema WHERE type IN ('table','view') AND name = ?",
          [tblName],
        );
        const ddl = String(ddlRows[0]?.sql ?? "");
        const [stamp] = await query(
          "SELECT d.file, s.schema_version AS schemaVersion, t.type AS kind FROM pragma_database_list d, pragma_schema_version s, pragma_table_list t WHERE d.name='main' AND t.schema='main' AND t.name=?",
          [tblName],
        );
        return ok({
          columns,
          ddl,
          stamp:
            stamp?.file && Number.isSafeInteger(stamp.schemaVersion)
              ? { ...stamp, canWrite: typeof db.transaction === "function" }
              : undefined,
        });
      }
      case "rows": {
        const { sql, limit, offset, params } = command;
        if (
          !Number.isSafeInteger(limit)
          || limit < 1
          || limit > 10000
          || !Number.isSafeInteger(offset)
          || offset < 0
        ) {
          throw new Error("Invalid page size or offset");
        }
        const { knownTotal } = command;
        const total =
          typeof db.onChange === "function"
          && knownTotal !== undefined
          && Number.isSafeInteger(knownTotal)
          && knownTotal >= 0
            ? knownTotal
            : Number(
                (
                  await query(`SELECT COUNT(*) as total FROM (${sql})`, params)
                )[0]?.total ?? 0,
              );
        const rows = await query(
          `SELECT * FROM (${sql}) LIMIT ${limit} OFFSET ${offset}`,
          params,
        );
        return ok({
          rows: rows as Record<string, SqlValue>[],
          columns: Object.keys(rows[0] ?? {}),
          total,
        });
      }
      case "exec": {
        const result = await db.exec(command.sql, command.params);
        return ok({
          lastInsertRowid: result.lastInsertRowid ?? 0,
          changes: result.changes ?? 0,
        });
      }
      case "release":
      case "rollback": {
        if (!db.devTool) {
          throw new Error("DevTool API not available on this database");
        }
        if (command.type === "rollback") {
          await db.devTool.rollback(command.version, command.expectedVersion);
          return ok({ currentVersion: command.version });
        }
        await db.devTool.release(command.config, command.expectedVersion);
        return ok({
          devVersion: `${target.name}-dev-${command.config.version}`,
        });
      }
      case "version": {
        if (db.devTool?.getInfo) {
          return ok({ version: (await db.devTool.getInfo(auto)).version });
        }
        try {
          const [row] = await query("PRAGMA user_version");
          const value = Number(row?.user_version ?? 0);
          if (value > 0) {
            const major = Math.floor(value / 1000000);
            const minor = Math.floor((value % 1000000) / 1000);
            return ok({ version: `${major}.${minor}.${value % 1000}` });
          }
        } catch {
          // Older versions may only have migration metadata.
        }
        const record = Object.values(window.__web_sqlite?.databases ?? {}).find(
          (entry) => entry.db === db,
        );
        const versions = Array.from(record?.migrationSQL?.keys() ?? []);
        versions.sort((a, b) =>
          b.localeCompare(a, undefined, { numeric: true }),
        );
        return ok({ version: versions[0] ?? "0.0.0" });
      }
      default:
        throw new Error("Unknown database operation.");
    }
  } catch (error) {
    return resolve() !== db ? stale : { success: false, error: String(error) };
  }
}

async function request<C extends Command>(
  target: Target,
  command: C,
): Promise<ServiceResponse<Results[C["type"]]>> {
  // Only the read-only navigator can inspect a sibling before it is selected.
  const browsing = command.type === "overview" || command.type === "summary";
  const selection = browsing ? target : currentSelection(target);
  const stale = {
    success: false,
    stale: true,
    error: "The selected database is no longer available.",
  };
  if (!selection) {
    return stale;
  }
  try {
    const reply = await inspectedWindowBridge.execute({
      options: { database: selection },
      func: inspectDatabase,
      args: [
        selection,
        JSON.stringify(command, (_, value) => {
          if (typeof value === "bigint") {
            return { $sqlite: ["int", String(value)] };
          }
          if (value instanceof ArrayBuffer) {
            value = new Uint8Array(value);
          }
          if (value instanceof Uint8Array) {
            return { $sqlite: ["blob", Array.from(value)] };
          }
          return value;
        }),
      ],
    });
    if (!browsing && selection !== currentSelection(target)) {
      return stale;
    }
    if (!reply.success || !reply.data) {
      return {
        success: false,
        error: reply.error,
        stale: reply.stale,
        unsupported: reply.unsupported,
      };
    }
    const data = JSON.parse(reply.data, (_, value) => {
      const marker = value?.$sqlite;
      if (command.type !== "completions" && Array.isArray(marker)) {
        if (marker[0] === "int") {
          return BigInt(marker[1]);
        }
        if (marker[0] === "blob") {
          return Uint8Array.from(marker[1]);
        }
      }
      return value;
    });
    // The legacy console has no onChange. Refresh once after its own commands only.
    if (command.type === "console" && data.changes === undefined) {
      receiveChange({ ...selection, changeId: undefined });
    }
    return { success: true, data };
  } catch (error) {
    return error instanceof StaleDocumentError
      || (!browsing && selection !== currentSelection(target))
      ? stale
      : { success: false, error: String(error) };
  }
}

export const getDatabaseOverview = (
  target: DatabaseTarget,
  includeObjects = true,
) => request(target, { type: "overview", includeObjects });

export type TableCounts = {
  objects: SchemaObject[];
  counts: DatabaseOverview["counts"];
  revision: number;
};

export async function getTableCounts(
  target: DatabaseTarget,
  objects: SchemaObject[],
  previous?: TableCounts,
): Promise<ServiceResponse<TableCounts>> {
  const revision = selectedRevision(target);
  const tables = objects
    .filter(({ type, name, indirect }) => {
      if (type !== "table" || typeof name !== "string") {
        return false;
      }
      // Several commits can arrive between counts. Only update existing badges.
      return (
        !previous
        || (Object.hasOwn(previous.counts, name)
          && selectedRevision(target, indirect ? undefined : name)
            > previous.revision)
      );
    })
    .map((o) => o.name);
  if (!tables.length) {
    return {
      success: true,
      data: { objects, counts: previous?.counts ?? {}, revision },
    };
  }
  const { data, ...status } = await request(target, { type: "counts", tables });
  if (!data) {
    return status;
  }
  const counts = { ...previous?.counts };
  for (const name of tables) {
    delete counts[name];
  }
  return {
    ...status,
    data: { objects, counts: { ...counts, ...data }, revision },
  };
}

export const getObjects = (target: Target) =>
  request(target, { type: "objects" });
export const getCompletions = (target: Target) =>
  request(target, { type: "completions" });
export const getDatabaseInfo = (
  target: Target,
  options?: { requireSeedPreview?: boolean },
) => request(target, { type: "info", ...options });
export const getReleases = (target: Target) =>
  request(target, { type: "releases" });
export const previewSeed = (target: Target, sql: string) =>
  request(target, { type: "preview", sql });
export const executeSQL = (target: Target, sql: string) =>
  request(target, { type: "console", sql });

export const getTableList = (target: Target) =>
  request(target, { type: "tables" });

export const getTableSchema = (target: Target, tableName: string) =>
  request(target, { type: "schema", tableName });

export const queryTableData = (
  target: Target,
  sql: string,
  limit: number,
  offset: number,
  params?: SQLParams,
  knownTotal?: number,
) => request(target, { type: "rows", sql, limit, offset, params, knownTotal });

export const execSQL = (target: Target, sql: string, params?: SQLParams) =>
  request(target, { type: "exec", sql, ...(params && { params }) });

export const devRelease = (
  target: Target,
  version: string,
  migrationSQL?: string,
  seedSQL?: string,
  expectedVersion?: string,
) =>
  request(target, {
    type: "release",
    expectedVersion,
    config: {
      version,
      migrationSQL: migrationSQL ?? "",
      ...(seedSQL !== undefined && { seedSQL }),
    },
  });

export const devRollback = (
  target: Target,
  version: string,
  expectedVersion?: string,
) => request(target, { type: "rollback", version, expectedVersion });

export const getDbVersion = (target: Target) =>
  request(target, { type: "version" });

export type OpfsScope = Results["storage"] & { target: DatabaseTarget };

export const getStorage = (target: Target) =>
  request(target, { type: "storage" });

export const getDatabaseSummary = (target: DatabaseTarget) =>
  request(target, { type: "summary" });

export function inScope(scope: OpfsScope, path: string) {
  return (
    currentSelection(scope.target)
    && path.startsWith(scope.directory + "/")
    && !path.split("/").some((part) => !part || part === "." || part === "..")
  );
}

export function isSQLite(path: string) {
  return /\.(?:db|sqlite3?)$/i.test(path);
}

export function isDatabaseFile(path: string) {
  return /\.(?:sqlite3?|db)(?:-.*)?$/i.test(path.split("/").at(-1) ?? "");
}

function protectedPath(scope: OpfsScope, path: string) {
  return (
    isDatabaseFile(path)
    || `${scope.directory}/${scope.activeFile}`.startsWith(path + "/")
  );
}

const outside = {
  success: false,
  error:
    "This operation is unavailable for the selected database file or directory.",
};

export async function listOpfsInPage(
  pathArg: string,
  activePath: string,
  metadataPath: string,
) {
  try {
    const ok = <T>(data: T) => ({ success: true as const, data });
    const fail = (message: string) => ({
      success: false as const,
      error: message,
    });

    // Helper function to format file sizes
    const formatFileSize = (bytes: number): string => {
      if (bytes < 1024) {
        return `${bytes} B`;
      }
      if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
      }
      if (bytes < 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
      }
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    };

    // Phase 1: Access OPFS root and navigate to path
    if (typeof navigator === "undefined" || !navigator.storage) {
      return fail("OPFS not supported in this browser");
    }

    const root = await navigator.storage.getDirectory();

    let currentDir = root;
    for (const segment of pathArg.split("/")) {
      currentDir = await currentDir.getDirectoryHandle(segment);
    }

    // Helper function to detect file type (F-012)
    const detectFileType = (filename: string): string | undefined => {
      const ext = filename.toLowerCase();
      if (
        ext.endsWith(".sqlite")
        || ext.endsWith(".db")
        || ext.endsWith(".sqlite3")
      ) {
        return "SQLite Database";
      }
      if (ext.endsWith(".json")) {
        return "JSON Data";
      }
      if (ext.endsWith(".txt") || ext.endsWith(".md")) {
        return "Text File";
      }
      if (
        ext.endsWith(".png")
        || ext.endsWith(".jpg")
        || ext.endsWith(".jpeg")
        || ext.endsWith(".svg")
      ) {
        return "Image File";
      }
      // Use extension as type for unknown files
      const dotIndex = ext.lastIndexOf(".");
      return dotIndex >= 0 ? ext.slice(dotIndex + 1).toUpperCase() : undefined;
    };

    // Phase 2: List directory contents and filter
    const entries: OpfsFileEntry[] = [];
    const dataDirectory = activePath.slice(0, activePath.lastIndexOf("/"));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const entry of (currentDir as any).values()) {
      const entryName = entry.name;
      const entryPath = `${pathArg}/${entryName}`;

      // Get entry metadata
      const kind = entry.kind;
      let size = 0;
      let lastModified: number | undefined = undefined;
      let fileType: string | undefined = undefined;
      let itemCount:
        | {
            files: number;
            directories: number;
          }
        | undefined = undefined;

      if (kind === "file") {
        // Phase 2a: File metadata (F-012 enhanced)
        try {
          const file = await entry.getFile();
          size = file.size;
          lastModified = file.lastModified;
          fileType = detectFileType(entryName);
        } catch {
          // File might be inaccessible, skip
          continue;
        }
      } else {
        // Phase 2b: Directory item counting (F-012 enhanced)
        try {
          const dirHandle = await currentDir.getDirectoryHandle(entryName, {
            create: false,
          });
          let files = 0;
          let directories = 0;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          for await (const child of (dirHandle as any).values()) {
            if (child.kind === "file") {
              files++;
            } else if (child.kind === "directory") {
              directories++;
            }
          }
          itemCount = { files, directories };
        } catch {
          // Cannot access directory contents, continue without item count
        }
      }

      let purpose: OpfsFileEntry["purpose"];
      if (kind === "file") {
        if (entryPath === activePath) {
          purpose = "Current data";
        } else if (entryPath === metadataPath) {
          purpose = "Version history";
        } else if (
          pathArg === dataDirectory
          && entryName.endsWith(".dev.sqlite3")
        ) {
          purpose = "Development copy";
        } else if (
          pathArg === dataDirectory
          && entryName.endsWith(".sqlite3")
        ) {
          purpose = "Data file";
        }
      }
      entries.push({
        name: entryName,
        purpose,
        path: entryPath,
        type: kind === "file" ? ("file" as const) : ("directory" as const),
        size,
        sizeFormatted: formatFileSize(size),
        lastModified,
        fileType, // NEW: F-012
        itemCount, // NEW: F-012
      });
    }

    const rank = (entry: OpfsFileEntry) =>
      entry.path === activePath || activePath.startsWith(entry.path + "/")
        ? 0
        : entry.path === metadataPath
          ? 1
          : 2;
    entries.sort(
      (a, b) =>
        rank(a) - rank(b)
        || a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    return ok(entries);
  } catch (error) {
    return { success: false as const, error: String(error) };
  }
}

export const getOpfsFiles = async (
  scope: OpfsScope,
  path = scope.directory,
): Promise<ServiceResponse<OpfsFileEntry[]>> => {
  if (
    !currentSelection(scope.target)
    || (path !== scope.directory && !inScope(scope, path))
  ) {
    return outside;
  }
  return inspectedWindowBridge.execute({
    options: { database: scope.target },
    func: listOpfsInPage,
    args: [
      path,
      `${scope.directory}/${scope.activeFile}`,
      `${scope.directory}/${scope.metadataFile}`,
    ],
  });
};

export const downloadOpfsFile = (scope: OpfsScope, path: string) =>
  saveFile(scope, path);

export const activeVersion = (activeFile: string) =>
  activeFile
    .split("/")
    .at(-1)!
    .replace(/(?:\.dev)?\.sqlite3$/, "");

export function exportFilename(target: DatabaseTarget, activeFile: string) {
  const version = activeVersion(activeFile);
  const name = target.name.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_");
  return name + "-" + (version === "default" ? "0.0.0" : version) + ".sqlite3";
}

export async function exportCurrent(target: DatabaseTarget) {
  const storage = await getStorage(target);
  if (!storage.data) {
    return { success: false, error: storage.error };
  }
  const { directory, activeFile } = storage.data;
  return saveFile(
    { ...storage.data, target },
    directory + "/" + activeFile,
    exportFilename(target, activeFile),
  );
}

export async function saveFileInPage(
  filePath: string,
  target: DatabaseTarget,
  exportName: string,
) {
  try {
    const registry = window as unknown as Record<
      symbol,
      (name: string, id: string) => DBInterface | undefined
    >;
    const resolve = () =>
      registry[Symbol.for("web-sqlite-devtools.resolve")]?.(
        target.name,
        target.instanceId,
      );
    const db = resolve();
    if (!db) {
      throw new Error("The selected connection closed.");
    }
    const segments = filePath.split("/");
    const filename = segments.pop()!;
    let file: File;
    if (exportName && typeof db.export === "function") {
      file = await db.export();
      if (file.name !== exportName) {
        throw new Error("The current migration changed. Export again.");
      }
    } else {
      let dir = await navigator.storage.getDirectory();
      for (const segment of segments) {
        dir = await dir.getDirectoryHandle(segment);
      }
      file = await (await dir.getFileHandle(filename)).getFile();
      if (exportName) {
        const [main] = await db.query<{ file: string }>(
          "SELECT file FROM pragma_database_list WHERE name='main'",
          undefined,
          { role: "devTool" },
        );
        if (main?.file.replace(/^\//, "") !== filePath) {
          throw new Error("The current migration changed. Export again.");
        }
      }
    }
    if (resolve() !== db) {
      throw new Error("The selected connection changed.");
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = exportName || filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return { success: true, data: { filename: link.download } };
  } catch (error) {
    return { success: false, error: String(error) };
  }
}

/** File URLs belong to the page origin. Trigger the download in that document. */
async function saveFile(
  scope: OpfsScope,
  path: string,
  exportName = "",
): Promise<ServiceResponse<OpfsDownloadResult>> {
  if (!inScope(scope, path)) {
    return outside;
  }
  return inspectedWindowBridge.execute({
    options: { database: scope.target },
    func: saveFileInPage,
    args: [path, scope.target, exportName],
  });
}

export async function deleteFileInPage(
  filePath: string,
  target: DatabaseTarget,
) {
  try {
    const ok = <T>(data: T) => ({ success: true as const, data });
    const fail = (message: string) => ({
      success: false as const,
      error: message,
    });

    // Phase 1: Validate and navigate to parent directory
    if (typeof navigator === "undefined" || !navigator.storage) {
      return fail("OPFS not supported in this browser");
    }

    const root = await navigator.storage.getDirectory();
    const pathParts = filePath.split("/").filter(Boolean);

    if (pathParts.length === 0) {
      return fail("Invalid path: empty path");
    }

    // Navigate to parent directory (all but last segment)
    let currentDir = root;
    for (let i = 0; i < pathParts.length - 1; i++) {
      try {
        currentDir = await currentDir.getDirectoryHandle(pathParts[i], {
          create: false,
        });
      } catch {
        return fail(`Path not found: ${filePath}`);
      }
    }

    // Phase 2: Delete file
    const filename = pathParts[pathParts.length - 1];
    const resolve = Reflect.get(
      window,
      Symbol.for("web-sqlite-devtools.resolve"),
    );
    if (!resolve?.(target.name, target.instanceId)) {
      return fail("The selected connection closed.");
    }
    try {
      await currentDir.removeEntry(filename, { recursive: false });
    } catch {
      return fail(`File not found: ${filePath}`);
    }

    // Phase 3: Return success
    return ok(undefined);
  } catch (error) {
    return { success: false as const, error: String(error) };
  }
}

export const deleteOpfsFile = async (
  scope: OpfsScope,
  path: string,
): Promise<ServiceResponse<void>> => {
  if (!inScope(scope, path) || protectedPath(scope, path)) {
    return outside;
  }
  return inspectedWindowBridge.execute({
    options: { database: scope.target },
    func: deleteFileInPage,
    args: [path, scope.target],
  });
};

export async function deleteDirectoryInPage(
  dirPath: string,
  target: DatabaseTarget,
) {
  try {
    const ok = <T>(data: T) => ({ success: true as const, data });
    const fail = (message: string) => ({
      success: false as const,
      error: message,
    });

    // Phase 1: Validate and navigate to parent directory
    if (typeof navigator === "undefined" || !navigator.storage) {
      return fail("OPFS not supported in this browser");
    }

    const root = await navigator.storage.getDirectory();
    const pathParts = dirPath.split("/").filter(Boolean);

    if (pathParts.length === 0) {
      return fail("Invalid path: empty path");
    }

    // Navigate to parent directory (all but last segment)
    let currentDir = root;
    for (let i = 0; i < pathParts.length - 1; i++) {
      try {
        currentDir = await currentDir.getDirectoryHandle(pathParts[i], {
          create: false,
        });
      } catch {
        return fail(`Path not found: ${dirPath}`);
      }
    }

    // Phase 2: Count items and delete
    const dirname = pathParts[pathParts.length - 1];
    let targetDir: FileSystemDirectoryHandle;
    try {
      targetDir = await currentDir.getDirectoryHandle(dirname, {
        create: false,
      });
    } catch {
      return fail(`Directory not found: ${dirPath}`);
    }

    // Count items before delete
    let itemCount = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const _ of (targetDir as any).values()) {
      itemCount++;
    }

    // Delete recursively
    const resolve = Reflect.get(
      window,
      Symbol.for("web-sqlite-devtools.resolve"),
    );
    if (!resolve?.(target.name, target.instanceId)) {
      return fail("The selected connection closed.");
    }
    try {
      await currentDir.removeEntry(dirname, { recursive: true });
    } catch {
      return fail(`Failed to delete directory: ${dirPath}`);
    }

    // Phase 3: Return success with item count
    return ok({ itemCount });
  } catch (error) {
    return { success: false as const, error: String(error) };
  }
}

export const deleteOpfsDirectory = async (
  scope: OpfsScope,
  path: string,
): Promise<ServiceResponse<{ itemCount: number }>> => {
  if (!inScope(scope, path) || protectedPath(scope, path)) {
    return outside;
  }
  return inspectedWindowBridge.execute({
    options: { database: scope.target },
    func: deleteDirectoryInPage,
    args: [path, scope.target],
  });
};

export async function readFileInPage(filePath: string) {
  try {
    const ok = <T>(data: T) => ({ success: true as const, data });
    const fail = (message: string) => ({
      success: false as const,
      error: message,
    });

    // 1. Validate and navigate to file
    if (typeof navigator === "undefined" || !navigator.storage) {
      return fail("OPFS not supported in this browser");
    }

    const root = await navigator.storage.getDirectory();
    const pathParts = filePath.split("/").filter(Boolean);

    if (pathParts.length === 0) {
      return fail("Invalid path: empty path");
    }

    // Navigate to parent directory
    let currentDir = root;
    for (let i = 0; i < pathParts.length - 1; i++) {
      try {
        currentDir = await currentDir.getDirectoryHandle(pathParts[i], {
          create: false,
        });
      } catch {
        return fail(`Path not found: ${filePath}`);
      }
    }

    // Get file handle
    const filename = pathParts[pathParts.length - 1];
    let fileHandle: FileSystemFileHandle;
    try {
      fileHandle = await currentDir.getFileHandle(filename, {
        create: false,
      });
    } catch {
      return fail(`File not found: ${filePath}`);
    }

    // 2. Get file and detect type
    const file = await fileHandle.getFile();
    const { size, lastModified, type: mimeType } = file;

    // Helper function to detect file type based on MIME and extension
    const detectFileType = (fileObj: File): "text" | "image" | "binary" => {
      const { type: mime, name } = fileObj;

      // Check MIME type first
      if (mime.startsWith("image/")) {
        return "image";
      }
      if (mime.startsWith("text/")) {
        return "text";
      }

      // Fallback to extension detection
      const ext = name.toLowerCase();
      if (/\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(name)) {
        return "image";
      }
      const textExtensions = [
        ".sql",
        ".log",
        ".txt",
        ".md",
        ".csv",
        ".xml",
        ".json",
        ".yaml",
        ".yml",
      ];

      if (textExtensions.some((extension) => ext.endsWith(extension))) {
        return "text";
      }

      return "binary";
    };

    const fileType = detectFileType(file);

    // Enforce file size limits
    const ONE_MB = 1024 * 1024;
    const TEN_MB = 10 * ONE_MB;
    const FIVE_MB = 5 * ONE_MB;

    if (fileType === "text" && size > TEN_MB) {
      return fail(
        `File too large for preview: ${Math.round(size / ONE_MB)} MB (limit: 10 MB)`,
      );
    }

    if (fileType === "image" && size > FIVE_MB) {
      return fail(
        `Image too large for preview: ${Math.round(size / ONE_MB)} MB (limit: 5 MB)`,
      );
    }

    // 3. Read content based on type
    let content: string;
    let warning: string | undefined;

    if (fileType === "text") {
      // Read text content
      try {
        content = await file.text();
        // Add warning for large text files
        if (size > ONE_MB) {
          warning = `Large file (${Math.round(size / ONE_MB)} MB)`;
        }
      } catch (encodingError) {
        return fail(`Failed to read file content: ${String(encodingError)}`);
      }
    } else if (fileType === "image") {
      // Chrome scripting results cannot transfer Blob objects.
      content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    } else {
      // Binary previews show only metadata, regardless of database size.
      content = "";
    }

    // Return response with content and metadata
    return ok({
      type: fileType,
      content,
      metadata: {
        size,
        lastModified,
        mimeType,
        ...(warning ? { warning } : {}),
      },
    });
  } catch (error) {
    return { success: false as const, error: String(error) };
  }
}

export const getFileContent = async (
  scope: OpfsScope,
  path: string,
): Promise<
  ServiceResponse<{
    type: "text" | "image" | "binary";
    content: string;
    metadata: {
      size: number;
      lastModified: number;
      mimeType: string;
    };
  }>
> => {
  if (!inScope(scope, path)) {
    return outside;
  }
  return inspectedWindowBridge.execute({
    options: { database: scope.target },
    func: readFileInPage,
    args: [path],
  });
};

/**
 * Database service API
 */
export const databaseService = Object.freeze({
  getObjects,
  getCompletions,
  getDatabaseInfo,
  getReleases,
  previewSeed,
  executeSQL,
  getTableList,
  getTableSchema,
  queryTableData,
  execSQL,
  devRelease,
  devRollback,
  getDbVersion,
  getOpfsFiles,
  downloadOpfsFile,
  deleteOpfsFile, // NEW: F-012
  deleteOpfsDirectory, // NEW: F-012
  getFileContent, // NEW: F-013
});
