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

declare global {
  interface Window {
    readonly sqlite?: Readonly<Record<string, DBInterface>>;
    readonly __web_sqlite?: WebSqliteNamespace;
  }
  interface WindowEventMap {
    "web-sqlite:ready": Event;
    "web-sqlite:opened": CustomEvent<{ dbName: string }>;
    "web-sqlite:closed": CustomEvent<{ dbName: string }>;
  }
}
