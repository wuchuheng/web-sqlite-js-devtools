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
): Promise<FileSnapshot> {
  if (!inScope(scope, path) || !isSQLite(path)) {
    throw new Error("Select a SQLite file from the current database.");
  }
  return readSnapshot(scope, path);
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

async function readSnapshot(
  scope: OpfsScope,
  path: string,
): Promise<FileSnapshot> {
  const selection = currentSelection(scope.target);
  const response = await inspectedWindowBridge.execute({
    options: { database: scope.target, world: "ISOLATED" },
    func: async (path: string) => {
      try {
        const parts = path.split("/");
        const name = parts.pop()!;
        let directory = await navigator.storage.getDirectory();
        for (const part of parts) {
          directory = await directory.getDirectoryHandle(part);
        }
        const file = await (await directory.getFileHandle(name)).getFile();
        // The base64 representation and its JSON envelope must fit in one Chrome reply.
        if (file.size > 32 * 1024 * 1024) {
          throw new Error(
            "Preview supports files up to 32 MiB. Download this file to inspect it.",
          );
        }
        const reader = new FileReader();
        const base64 = await new Promise<string>((resolve, reject) => {
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(file);
        });
        return { base64 };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
    args: [path],
  });
  if (response.base64 === undefined) {
    throw new Error(response.error ?? "Cannot read the snapshot.");
  }
  if (selection !== currentSelection(scope.target)) {
    throw new Error("The selected database changed.");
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
    worker.terminate();
    closed = true;
    for (const job of requests.values()) {
      job.reject(reason);
    }
    requests.clear();
  }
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
  function send<T>(message: { base64: string } | { sql: string }) {
    return new Promise<T>((resolve, reject) => {
      if (closed) {
        throw new Error("Preview closed.");
      }
      requests.set(++id, { resolve: (value) => resolve(value as T), reject });
      worker.postMessage({ id, ...message });
    });
  }
  try {
    const tables = await send<FileSnapshot["tables"]>({
      base64: response.base64,
    });
    return { tables, query: (sql) => send({ sql }), close };
  } catch (error) {
    close();
    throw error;
  }
}
