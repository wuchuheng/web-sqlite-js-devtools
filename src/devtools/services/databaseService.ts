import {
  inspectedWindowBridge,
  StaleDocumentError,
} from "../bridge/inspectedWindow";
import type {
  DBInterface,
  ReleaseConfig,
  SQLParams,
  SqlValue,
} from "../../types/DB";
import type { DatabaseTarget } from "@/shared/messages";
import { currentSelection } from "./inspectionSession";

export type { ReleaseConfig, SQLParams, SqlValue };

export type ServiceResponse<T> = {
  success: boolean;
  data?: T;
  error?: string;
  stale?: boolean;
};

/**
 * Column information from PRAGMA table_info
 */
export type ColumnInfo = {
  cid: number; // Column ID (0-indexed)
  name: string; // Column name
  type: string; // Declared type (INTEGER, TEXT, etc.)
  notnull: number; // 1 if NOT NULL, 0 otherwise
  dflt_value: SqlValue | undefined; // Default value (null if none)
  pk: number; // 1 if PRIMARY KEY, 0 otherwise
};

/**
 * Table schema with columns and DDL
 */
export type TableSchema = {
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
  fileType?: string; // NEW: "SQLite Database", "JSON Data", etc. (F-012)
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
  blobUrl: string; // Object URL for download
  filename: string; // Extracted filename
};

type Target = DatabaseTarget | null | undefined;
type Command =
  | { type: "tables" }
  | { type: "schema"; tableName: string }
  | { type: "rows"; sql: string; limit: number; offset: number }
  | { type: "exec"; sql: string; params?: SQLParams }
  | { type: "release"; config: ReleaseConfig }
  | { type: "rollback"; version: string }
  | { type: "version" };

type Results = {
  tables: string[];
  schema: TableSchema;
  rows: QueryResult;
  exec: ExecResult;
  release: DevReleaseResult;
  rollback: RollbackResult;
  version: DbVersionResult;
};

// Chrome serializes this function without its surrounding module scope.
async function inspectDatabase(
  target: DatabaseTarget,
  command: Command,
): Promise<ServiceResponse<Results[keyof Results]>> {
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
  const ok = <T>(data: T) =>
    resolve() === db ? { success: true, data } : stale;
  const query = (sql: string, params?: SQLParams) => {
    if (resolve() !== db) {
      throw new Error(stale.error);
    }
    return db.query<Record<string, unknown>>(sql, params);
  };

  try {
    switch (command.type) {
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
        // Get column details from PRAGMA table_info
        const pragmaSql = `PRAGMA table_info(${escapeIdentifier(tblName)})`;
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
          }),
        );

        const ddlRows = await query(
          "SELECT sql FROM sqlite_master WHERE type='table' AND name = ?",
          [tblName],
        );
        let ddl = String(ddlRows[0]?.sql ?? "");
        // If DDL is empty, generate it from column schema
        if (!ddl) {
          const columnDefs = columns.map((col) => {
            let def = `    ${escapeIdentifier(col.name)} ${col.type || "TEXT"}`;
            if (col.pk > 0) {
              def += " PRIMARY KEY";
            }
            if (col.notnull > 0) {
              def += " NOT NULL";
            }
            if (col.dflt_value !== null) {
              def += ` DEFAULT ${String(col.dflt_value)}`;
            }
            return def;
          });
          ddl = `CREATE TABLE ${escapeIdentifier(tblName)} (\n${columnDefs.join(",\n")}\n);`;
        }

        return ok({ columns, ddl });
      }
      case "rows": {
        const { sql, limit, offset } = command;
        const countRows = await query(`SELECT COUNT(*) as total FROM (${sql})`);
        const total = Number(countRows[0]?.total ?? 0);
        const rows = await query(
          `SELECT * FROM (${sql}) LIMIT ${limit} OFFSET ${offset}`,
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
          await db.devTool.rollback(command.version);
          return ok({ currentVersion: command.version });
        }
        await db.devTool.release(command.config);
        return ok({
          devVersion: `${target.name}-dev-${command.config.version}`,
        });
      }
      case "version": {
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
  const selection = currentSelection(target);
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
      args: [selection, command],
    });
    if (selection !== currentSelection(target)) {
      return stale;
    }
    return reply as ServiceResponse<Results[C["type"]]>;
  } catch (error) {
    return error instanceof StaleDocumentError
      || selection !== currentSelection(target)
      ? stale
      : { success: false, error: String(error) };
  }
}

export const getTableList = (target: Target) =>
  request(target, { type: "tables" });

export const getTableSchema = (target: Target, tableName: string) =>
  request(target, { type: "schema", tableName });

export const queryTableData = (
  target: Target,
  sql: string,
  limit: number,
  offset: number,
) => request(target, { type: "rows", sql, limit, offset });

export const execSQL = (target: Target, sql: string, params?: SQLParams) =>
  request(target, { type: "exec", sql, ...(params && { params }) });

export const devRelease = (
  target: Target,
  version: string,
  migrationSQL?: string,
  seedSQL?: string,
) =>
  request(target, {
    type: "release",
    config: {
      version,
      migrationSQL: migrationSQL ?? "",
      ...(seedSQL !== undefined && { seedSQL }),
    },
  });

export const devRollback = (target: Target, version: string) =>
  request(target, { type: "rollback", version });

export const getDbVersion = (target: Target) =>
  request(target, { type: "version" });

/**
 * List OPFS files with lazy loading
 *
 * @remarks
 * 1. Access OPFS root and navigate to path
 * 2. List directory contents and filter
 * 3. Format and return entries
 *
 * @param path - Optional path to navigate to (defaults to root)
 * @param dbname - Optional database name to filter entries
 * @returns OPFS file entries with metadata
 *
 * @example
 * ```typescript
 * const result = await databaseService.getOpfsFiles();
 * if (result.success) {
 *   console.log(result.data); // [{ name: "file.sqlite", type: "file", ... }]
 * }
 * ```
 */
export const getOpfsFiles = async (
  path?: string,
  dbname?: string,
): Promise<ServiceResponse<OpfsFileEntry[]>> => {
  return inspectedWindowBridge.execute({
    func: async (pathArg?: string, dbnameArg?: string) => {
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

        // Navigate to path if provided
        let currentDir = root;
        if (pathArg && pathArg.trim() !== "") {
          const segments = pathArg.split("/").filter(Boolean);
          for (const segment of segments) {
            try {
              currentDir = await currentDir.getDirectoryHandle(segment, {
                create: false,
              });
            } catch {
              return fail(`Path not found: ${pathArg}`);
            }
          }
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
          return dotIndex >= 0
            ? ext.slice(dotIndex + 1).toUpperCase()
            : undefined;
        };

        // Phase 2: List directory contents and filter
        const entries: OpfsFileEntry[] = [];
        const basePath = pathArg ? pathArg.replace(/^\/+|\/+$/g, "") : "";

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for await (const entry of (currentDir as any).values()) {
          const entryName = entry.name;
          const entryPath = basePath ? `${basePath}/${entryName}` : entryName;

          // Filter by dbname if provided
          if (dbnameArg && !entryName.includes(dbnameArg)) {
            continue;
          }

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

          entries.push({
            name: entryName,
            path: entryPath,
            type: kind === "file" ? ("file" as const) : ("directory" as const),
            size,
            sizeFormatted: formatFileSize(size),
            lastModified,
            fileType, // NEW: F-012
            itemCount, // NEW: F-012
          });
        }

        // Phase 3: Return formatted entries
        return ok(entries);
      } catch (error) {
        return { success: false as const, error: String(error) };
      }
    },
    args: [path, dbname],
  });
};

/**
 * Download OPFS file to user's machine
 *
 * @remarks
 * 1. Resolve file handle from path
 * 2. Read file and create blob URL
 * 3. Return response with cleanup responsibility
 *
 * @param path - Path to the file to download
 * @returns Download result with blob URL and filename
 *
 * **IMPORTANT**: The caller is responsible for cleanup:
 * ```typescript
 * const result = await databaseService.downloadOpfsFile(path);
 * if (result.success) {
 *   // Use blobUrl for download
 *   // Later: URL.revokeObjectURL(result.data.blobUrl);
 * }
 * ```
 */
export const downloadOpfsFile = async (
  path: string,
): Promise<ServiceResponse<OpfsDownloadResult>> => {
  return inspectedWindowBridge.execute({
    func: async (filePath: string) => {
      try {
        const ok = <T>(data: T) => ({ success: true as const, data });
        const fail = (message: string) => ({
          success: false as const,
          error: message,
        });

        // Phase 1: Resolve file handle from path
        if (typeof navigator === "undefined" || !navigator.storage) {
          return fail("OPFS not supported in this browser");
        }

        const root = await navigator.storage.getDirectory();

        // Split path into segments and navigate
        const segments = filePath.split("/").filter(Boolean);
        if (segments.length === 0) {
          return fail("Invalid path: empty path");
        }

        // Navigate to parent directory
        let currentDir = root;
        for (let i = 0; i < segments.length - 1; i++) {
          try {
            currentDir = await currentDir.getDirectoryHandle(segments[i], {
              create: false,
            });
          } catch {
            return fail(`Path not found: ${filePath}`);
          }
        }

        // Get file handle
        const filename = segments[segments.length - 1];
        let fileHandle: FileSystemFileHandle;
        try {
          fileHandle = await currentDir.getFileHandle(filename, {
            create: false,
          });
        } catch {
          return fail(`File not found: ${filePath}`);
        }

        // Phase 2: Read file and create blob URL
        const file = await fileHandle.getFile();
        const arrayBuffer = await file.arrayBuffer();
        const blob = new Blob([arrayBuffer], { type: file.type });
        const blobUrl = URL.createObjectURL(blob);

        // Phase 3: Return response with cleanup responsibility
        return ok({ blobUrl, filename });
      } catch (error) {
        return { success: false as const, error: String(error) };
      }
    },
    args: [path],
  });
};

/**
 * Delete OPFS file (F-012)
 *
 * @remarks
 * 1. Navigate to file path in OPFS
 * 2. Delete file using removeEntry()
 * 3. Return success response
 *
 * @param path - Full path to the file to delete
 * @returns Service response (void on success, error on failure)
 *
 * @example
 * ```typescript
 * const result = await databaseService.deleteOpfsFile("/data/test.db");
 * if (result.success) {
 *   console.log("File deleted successfully");
 * } else {
 *   console.error("Delete failed:", result.error);
 * }
 * ```
 */
export const deleteOpfsFile = async (
  path: string,
): Promise<ServiceResponse<void>> => {
  return inspectedWindowBridge.execute({
    func: async (filePath: string) => {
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
    },
    args: [path],
  });
};

/**
 * Delete OPFS directory recursively (F-012)
 *
 * @remarks
 * 1. Navigate to directory path in OPFS
 * 2. Count items before delete
 * 3. Delete recursively using removeEntry()
 *
 * @param path - Full path to the directory to delete
 * @returns Service response with item count on success, error on failure
 *
 * @example
 * ```typescript
 * const result = await databaseService.deleteOpfsDirectory("/data/old");
 * if (result.success) {
 *   console.log(`Deleted ${result.data.itemCount} items`);
 * } else {
 *   console.error("Delete failed:", result.error);
 * }
 * ```
 */
export const deleteOpfsDirectory = async (
  path: string,
): Promise<ServiceResponse<{ itemCount: number }>> => {
  return inspectedWindowBridge.execute({
    func: async (dirPath: string) => {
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
    },
    args: [path],
  });
};

/**
 * Get file content from OPFS for preview (F-013)
 *
 * @remarks
 * 1. Navigate to file path and retrieve file handle
 * 2. Detect file type and read content appropriately
 * 3. Return content with metadata and enforce size limits
 *
 * @param path - Full path to the file in OPFS
 * @returns File content response with type, content, and metadata
 *
 * @example
 * ```typescript
 * const result = await databaseService.getFileContent("/logs/app.log");
 * if (result.success) {
 *   console.log(result.data.type); // "text"
 *   console.log(result.data.content); // "file contents..."
 *   console.log(result.data.metadata.size); // 1234
 * }
 * ```
 */
export const getFileContent = async (
  path: string,
): Promise<
  ServiceResponse<{
    type: "text" | "image" | "binary";
    content: string | Blob;
    metadata: {
      size: number;
      lastModified: Date;
      mimeType: string;
    };
  }>
> => {
  return inspectedWindowBridge.execute({
    func: async (filePath: string) => {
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
          const textExtensions = [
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
        let content: string | Blob;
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
            return fail(
              `Failed to read file content: ${String(encodingError)}`,
            );
          }
        } else {
          // Return file as Blob for images and binary
          content = new Blob([await file.arrayBuffer()], { type: mimeType });
        }

        // Return response with content and metadata
        return ok({
          type: fileType,
          content,
          metadata: {
            size,
            lastModified: new Date(lastModified),
            mimeType,
            ...(warning ? { warning } : {}),
          },
        });
      } catch (error) {
        return { success: false as const, error: String(error) };
      }
    },
    args: [path],
  });
};

/**
 * Database service API
 */
export const databaseService = Object.freeze({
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
