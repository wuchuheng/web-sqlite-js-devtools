import init from "@sqlite.org/sqlite-wasm";
import { openBlob } from "./blobVfs";
import { dumpSql } from "./dumpSql";
import { createReader } from "./snapshotReader";

let reader: Awaited<ReturnType<typeof createReader>>;

self.onmessage = async ({
  data,
}: MessageEvent<{ id: number; sql: string; file?: Blob; dump?: boolean }>) => {
  const { id, sql, file } = data;
  try {
    if (file && data.dump) {
      const sqlite = await init();
      const db = file.size
        ? openBlob(sqlite, file)
        : new sqlite.oo1.DB(":memory:", "c");
      try {
        self.postMessage({ id, result: dumpSql(db) });
      } finally {
        db.close();
      }
    } else if (file) {
      reader = await createReader(
        file.size > 32 * 1024 * 1024
          ? file
          : new Uint8Array(await file.arrayBuffer()),
      );
      self.postMessage({ id, result: reader.tables });
    } else {
      self.postMessage({ id, result: reader.query(sql) });
    }
  } catch (error) {
    const message = String(error);
    self.postMessage({
      id,
      error: /not authorized|readonly|SQLITE_AUTH/i.test(message)
        ? "Read only. Use a SELECT query to inspect this snapshot."
        : /SQLITE_TOOBIG/.test(message)
          ? "This value exceeds the 8 MiB preview limit. Select length(column) for its size, or download the file."
          : message,
    });
  }
};
