import type { DatabaseRecord, DBInterface } from "./DB";

export interface DatabaseChangeEvent {
  action: "opened" | "closed";
  dbName: string;
  databases: string[];
}

export interface WebSqliteNamespace {
  readonly databases: Record<string, DatabaseRecord>;
  onDatabaseChange(callback: (event: DatabaseChangeEvent) => void): () => void;
}

// The inspected page may load a different library version or none at all.
// Keep this shape separate from the bundled offscreen library's Window types.
export interface InspectedGlobals {
  readonly sqlite?: Readonly<Record<string, DBInterface>>;
  readonly __web_sqlite?: WebSqliteNamespace;
}
