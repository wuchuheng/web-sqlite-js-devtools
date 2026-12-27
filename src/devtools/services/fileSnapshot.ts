import { inspectedWindowBridge } from "../bridge/inspectedWindow";
import { inScope, isSQLite, type OpfsScope } from "./databaseService";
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
  const selection = currentSelection(scope.target);
  if (!selection || !inScope(scope, path) || !isSQLite(path)) {
    throw new Error("Select a SQLite file from the current database.");
  }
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
        return { error: String(error) };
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
