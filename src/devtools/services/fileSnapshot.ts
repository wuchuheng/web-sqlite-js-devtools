import type { DatabaseTarget } from "@/shared/messages";
import type { DBInterface } from "@/types/DB";
import { inspectedWindowBridge } from "../bridge/inspectedWindow";
import {
  inScope,
  isSQLite,
  type OpfsScope,
  type ServiceResponse,
} from "./databaseService";
import { currentSelection } from "./inspectionSession";

export type FileSnapshot = {
  tables: { name: string; count: number; sql: string }[];
  query(sql: string): Promise<{
    columns: string[];
    rows: (null | number | string | bigint | Uint8Array)[][];
    truncated: boolean;
  }>;
  close(): void;
};

export async function openSnapshot(
  scope: OpfsScope,
  path: string,
  options: ReadOptions = {},
): Promise<FileSnapshot> {
  if (!inScope(scope, path) || !isSQLite(path)) {
    throw new Error("Select a SQLite file from the current database.");
  }
  return readSnapshot(scope, path, options);
}

// beta.1 omits createdAt from getReleases(). Only the fixed metadata file
// and this read-only query are available before a connection is selected.
export async function getCreationTimes(
  scope: OpfsScope,
): Promise<ServiceResponse<Map<string, string>>> {
  const { target, directory, metadataFile } = scope;
  const modern = metadataFile === "metadata.sqlite3";
  if (
    (!modern && metadataFile !== "release.sqlite3")
    || !directory
    || directory === "."
    || directory === ".."
    || directory.includes("/")
    || directory !== (modern ? target.name : target.name + ".sqlite3")
  ) {
    throw new Error("Unknown database metadata path.");
  }
  // The chooser can list many databases. Hold only one automatic snapshot at a time.
  return navigator.locks.request("web-sqlite-devtools.metadata", async () => {
    const snapshot = await readSnapshot(scope, directory + "/" + metadataFile);
    try {
      return { success: true, data: await readCreationTimes(snapshot) };
    } finally {
      snapshot.close();
    }
  });
}

export async function readCreationTimes(snapshot: {
  tables: FileSnapshot["tables"];
  query(sql: string): Promise<{ rows: unknown[][]; truncated: boolean }>;
}) {
  const times = new Map<string, string>();
  const release = snapshot.tables.find((table) => table.name === "release");
  // Page through the reader's row limit using the count from this same snapshot.
  let offset = 0;
  while (release && offset < release.count) {
    const { rows, truncated } = await snapshot.query(
      "SELECT version, createdAt FROM release ORDER BY id LIMIT -1 OFFSET "
        + offset,
    );
    for (const [version, date] of rows) {
      if (
        typeof version === "string"
        && typeof date === "string"
        && Number.isFinite(Date.parse(date))
      ) {
        times.set(version, date);
      }
    }
    if (!truncated || !rows.length) {
      break;
    }
    offset += rows.length;
  }
  return times;
}

type ReadOptions = {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
};

// A later getFile() might refer to different bytes. Hold one File until the last range.
export async function capture(
  path: string,
  id: string,
  offset: number,
  metadata: boolean,
  active?: { target: DatabaseTarget; filename: string },
) {
  const world = globalThis as unknown as Record<
    symbol,
    Map<string, { file: File; timer: number }>
  >;
  const files = (world[Symbol.for("web-sqlite-devtools.capture")] ??=
    new Map());
  const previous = files.get(id);
  clearTimeout(previous?.timer);
  files.delete(id);
  if (offset < 0) {
    return { base64: "", size: 0 };
  }
  try {
    let file = previous?.file;
    if (!file) {
      if (offset !== 0) {
        throw new Error("The snapshot expired. Retry to read a new copy.");
      }
      if (active) {
        const { target, filename } = active;
        const resolve = () =>
          (
            globalThis as unknown as Record<
              symbol,
              (name: string, id: string) => DBInterface | undefined
            >
          )[Symbol.for("web-sqlite-devtools.resolve")]?.(
            target.name,
            target.instanceId,
          );
        const db = resolve();
        if (!db?.export) {
          throw new Error(
            "This connection cannot export a snapshot. Choose SQLite3.",
          );
        }
        file = await db.export();
        if (resolve() !== db || file.name !== filename) {
          throw new Error("The active database changed. Export again.");
        }
      } else {
        const parts = path.split("/");
        const name = parts.pop()!;
        let dir = await navigator.storage.getDirectory();
        for (const part of parts) {
          dir = await dir.getDirectoryHandle(part);
        }
        file = await (await dir.getFileHandle(name)).getFile();
      }
      if (metadata && file.size > 32 * 1024 * 1024) {
        throw new Error("Metadata too large for automatic inspection.");
      }
    }
    const end = offset + 2 * 1024 * 1024;
    const reader = new FileReader();
    const base64 = await new Promise<string>((resolve, reject) => {
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(file.slice(offset, end));
    });
    if (end < file.size) {
      files.set(id, {
        file,
        timer: window.setTimeout(() => files.delete(id), 60000),
      });
    }
    return { base64, size: file.size };
  } catch (error) {
    return { error: String(error) };
  }
}

export async function databaseSql(
  scope: OpfsScope,
  filename: string,
  signal: AbortSignal,
) {
  const path = scope.directory + "/" + scope.activeFile;
  if (!inScope(scope, path) || !isSQLite(path)) {
    throw new Error("Invalid database file.");
  }
  const { file, send, close } = await snapshotWorker(scope, path, {
    signal,
    filename,
  });
  try {
    return await send<Blob>({ file, dump: true });
  } finally {
    close();
  }
}

async function readSnapshot(
  scope: OpfsScope,
  path: string,
  options?: ReadOptions,
): Promise<FileSnapshot> {
  const { file, send, close } = await snapshotWorker(scope, path, options);
  try {
    const tables = await send<FileSnapshot["tables"]>({ file });
    return { tables, query: (sql) => send({ sql }), close };
  } catch (error) {
    close();
    throw error;
  }
}

async function snapshotWorker(
  scope: OpfsScope,
  path: string,
  options?: ReadOptions & { filename?: string },
) {
  const active = options?.filename
    ? { target: scope.target, filename: options.filename }
    : undefined;
  const selection = currentSelection(scope.target);
  const token = crypto.randomUUID();
  const range = (offset: number) =>
    inspectedWindowBridge.execute({
      options: { database: scope.target, world: active ? "MAIN" : "ISOLATED" },
      func: capture,
      args: [path, token, offset, options === undefined, active],
    });
  const chunks: Blob[] = [];
  const signal = options?.signal;
  let offset = 0;
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { base64, size, error } = await range(offset);
      signal?.throwIfAborted();
      if (selection !== currentSelection(scope.target)) {
        throw new Error("The selected database changed.");
      }
      if (base64 === undefined) {
        throw new Error(error ?? "Cannot read the snapshot.");
      }
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      chunks.push(new Blob([bytes]));
      offset += bytes.length;
      if (offset === size) {
        break;
      }
      if (!bytes.length || offset > size) {
        throw new Error("Incomplete snapshot. Retry to read a new copy.");
      }
      options?.onProgress?.(Math.floor((100 * offset) / size));
    }
  } catch (error) {
    void range(-1).catch(() => {});
    throw error;
  }
  const worker = new Worker(new URL("./snapshot.worker.ts", import.meta.url), {
    type: "module",
  });
  let id = 0;
  let closed = false;
  const requests = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (reason: Error) => void }
  >();
  function close(reason = new Error("Preview closed.")) {
    signal?.removeEventListener("abort", aborted);
    worker.terminate();
    closed = true;
    for (const job of requests.values()) {
      job.reject(reason);
    }
    requests.clear();
  }
  const aborted = () =>
    close(new DOMException("Preview closed.", "AbortError"));
  signal?.addEventListener("abort", aborted, { once: true });
  worker.onerror = (event) =>
    close(new Error(event.message || "Could not load SQLite preview."));
  worker.onmessage = ({ data }) => {
    const job = requests.get(data.id);
    requests.delete(data.id);
    if (data.error) {
      job?.reject(new Error(data.error));
    } else {
      job?.resolve(data.result);
    }
  };
  function send<T>(message: { file: Blob; dump?: boolean } | { sql: string }) {
    return new Promise<T>((resolve, reject) => {
      if (closed) {
        throw new Error("Preview closed.");
      }
      requests.set(++id, { resolve: (value) => resolve(value as T), reject });
      worker.postMessage({ id, ...message });
    });
  }
  return { file: new Blob(chunks), send, close };
}
