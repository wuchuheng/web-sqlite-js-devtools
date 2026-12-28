import type { DatabaseTarget } from "@/shared/messages";
import type { DBInterface } from "@/types/DB";
import {
  inspectedWindowBridge,
  StaleDocumentError,
} from "../bridge/inspectedWindow";
import {
  executeSQL,
  type ConsoleResult,
  type ServiceResponse,
} from "./databaseService";
import { currentSelection } from "./inspectionSession";

type Mode = "run" | "explain" | "cursor";
export type QueryPage = ConsoleResult & {
  done: boolean;
  streaming: boolean;
  canStop: boolean;
};
type Request =
  | { type: "support" }
  | { type: "start"; id: string; mode: Mode; sql: string; limit: number }
  | { type: "read"; id: string; limit: number }
  | { type: "stop"; id: string };
type Session = {
  controller: AbortController;
  cursor?: Awaited<
    ReturnType<NonNullable<DBInterface["devTool"]["openCursor"]>>
  >;
  timer?: number;
};

// Chrome injects just this function into the original document.
export async function inPage(
  target: DatabaseTarget,
  request: Request,
): Promise<ServiceResponse<string>> {
  const page = window as unknown as Record<symbol, unknown>;
  const resolve = page[Symbol.for("web-sqlite-devtools.resolve")] as
    | ((name: string, id: string) => DBInterface | undefined)
    | undefined;
  const current = () => resolve?.(target.name, target.instanceId);
  const db = current();
  const stale = {
    success: false,
    stale: true,
    error: "The original connection closed.",
  };
  if (!db) {
    return stale;
  }
  const available =
    typeof db.devTool?.openCursor === "function"
    && typeof db.devTool.execute === "function";
  if (request.type === "support") {
    return { success: true, data: JSON.stringify(available) };
  }
  if (!available) {
    return {
      success: false,
      unsupported: true,
      error: "This connection does not support snapshot cursors.",
    };
  }

  const key = Symbol.for("web-sqlite-devtools.runs");
  const byDatabase = (page[key] ??= new WeakMap()) as WeakMap<
    DBInterface,
    Map<string, Session>
  >;
  let runs = byDatabase.get(db);
  if (!runs) {
    byDatabase.set(db, (runs = new Map()));
  }
  const { id } = request;
  let run = runs.get(id);
  if (request.type === "stop") {
    // Keep a short-lived cancellation marker if Stop arrived ahead of Start.
    if (!run) {
      runs.set(id, (run = { controller: new AbortController() }));
    }
    run.controller.abort();
    clearTimeout(run.timer);
    run.timer = window.setTimeout(() => runs.delete(id), 30000);
    await run.cursor?.close();
    return { success: true, data: "null" };
  }
  if (run?.controller.signal.aborted) {
    clearTimeout(run.timer);
    runs.delete(id);
    return { success: false, error: "AbortError: The query was stopped." };
  }
  if (request.type === "start") {
    if (run) {
      return { success: false, error: "The query is already running." };
    }
    runs.set(id, (run = { controller: new AbortController() }));
  }
  if (!run) {
    return {
      success: false,
      error: "The snapshot expired. Start a new query.",
    };
  }
  clearTimeout(run.timer);
  const { signal } = run.controller;
  let keep = false;
  try {
    let result: QueryPage;
    if (request.type === "start" && request.mode === "run") {
      const response = await db.devTool.execute!(request.sql, undefined, {
        signal,
      });
      result = { ...response, done: true, streaming: false, canStop: true };
    } else {
      if (request.type === "start") {
        const prefix = request.mode === "explain" ? "EXPLAIN QUERY PLAN " : "";
        run.cursor = await db.devTool.openCursor!(
          prefix + request.sql,
          undefined,
          { signal },
        );
      }
      signal.throwIfAborted();
      if (!run.cursor) {
        throw new Error("No active cursor.");
      }
      const batch = await run.cursor.fetch(request.limit);
      signal.throwIfAborted();
      result = {
        ...batch,
        columns: run.cursor.columns,
        streaming: true,
        canStop: true,
      };
    }
    if (current() !== db) {
      return stale;
    }
    // A positional result has no user-defined object keys.
    const data = JSON.stringify(result, (_, value) => {
      if (typeof value === "bigint") {
        return { $int: String(value) };
      }
      if (value instanceof Uint8Array) {
        return { $bytes: Array.from(value) };
      }
      return value;
    });
    keep = !result.done;
    return { success: true, data };
  } catch (error) {
    return { success: false, error: String(error) };
  } finally {
    clearTimeout(run.timer);
    if (keep) {
      run.timer = window.setTimeout(() => {
        runs.delete(id);
        run.controller.abort();
      }, 300000);
    } else {
      runs.delete(id);
      await run.cursor?.close();
    }
  }
}

async function call<T>(
  target: DatabaseTarget,
  request: Request,
): Promise<ServiceResponse<T>> {
  const selection = currentSelection(target);
  const stale = {
    success: false,
    stale: true,
    error: "The inspected database changed.",
  };
  if (request.type !== "stop" && !selection) {
    return stale;
  }
  try {
    const { data, ...response } = await inspectedWindowBridge.execute({
      options: { database: target },
      func: inPage,
      args: [target, request],
    });
    if (request.type !== "stop" && selection !== currentSelection(target)) {
      return stale;
    }
    if (!response.success || !data) {
      return response;
    }
    return {
      ...response,
      data: JSON.parse(data, (_, value) => {
        if (typeof value?.$int === "string") {
          return BigInt(value.$int);
        }
        if (Array.isArray(value?.$bytes)) {
          return Uint8Array.from(value.$bytes);
        }
        return value;
      }),
    };
  } catch (error) {
    if (error instanceof StaleDocumentError) {
      return stale;
    }
    return { success: false, error: String(error) };
  }
}

export const supportsCursor = (target: DatabaseTarget) =>
  call<boolean>(target, { type: "support" });
export const readQuery = (target: DatabaseTarget, id: string, limit: number) =>
  call<QueryPage>(target, { type: "read", id, limit });
export const stopQuery = (target: DatabaseTarget, id: string) =>
  call<void>(target, { type: "stop", id });
export async function startQuery(
  target: DatabaseTarget,
  id: string,
  sql: string,
  mode: Mode,
  limit: number,
): Promise<ServiceResponse<QueryPage>> {
  const result = await call<QueryPage>(target, {
    type: "start",
    id,
    sql,
    mode,
    limit,
  });
  // Unsupported is returned before any SQL is dispatched, never on execution failure.
  if (mode !== "run" || !result.unsupported) {
    return result;
  }
  const { data, ...reply } = await executeSQL(target, sql);
  return {
    ...reply,
    data: data && { ...data, done: true, streaming: false, canStop: false },
  };
}
