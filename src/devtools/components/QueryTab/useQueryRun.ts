import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useLayoutEffect, useRef, useState } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { databaseId } from "../../utils/databaseNames";
import {
  readQuery,
  startQuery,
  stopQuery,
  supportsCursor,
  type QueryPage,
} from "../../services/querySession";
import { RowBatches } from "./batches";

type Mode = "run" | "cursor" | "explain";
export type Result = QueryPage & {
  runId: string;
  mode: Mode;
  batches?: RowBatches;
};
type Pending = { runId: string; target: DatabaseTarget };
const initialBatchSize = 500;
const batchSize = 1000;

export function useQueryRun(
  target: DatabaseTarget | undefined,
  record: (sql: string) => void,
) {
  const key = target && databaseId(target);
  const support = useInspectedWindowRequest(
    () => supportsCursor(target!),
    [key],
    false,
    { enabled: !!target },
  );
  const available = !!target && !support.error && support.data;
  const pending = useRef<Pending>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { queryRunning: running, setQueryRunning: setRunning } = useDatabases();
  const [stopping, setStopping] = useState(false);

  useLayoutEffect(() => {
    setResult(undefined);
    setError("");
    setNotice("");
    setRunning(false);
    setStopping(false);
    return () => {
      setRunning(false);
      const old = pending.current;
      pending.current = undefined;
      if (old) {
        void stopQuery(old.target, old.runId).catch(() => {});
      }
    };
  }, [key]);

  async function run(sql: string, mode: Mode = "run") {
    const text = sql.trim();
    if (!target || pending.current || !text || (mode !== "run" && !available)) {
      return;
    }
    const runId = crypto.randomUUID();
    const request = { runId, target };
    pending.current = request;
    setRunning(true);
    setNotice("");
    setError("");
    setResult(undefined);
    try {
      let response = await startQuery(
        target,
        runId,
        text,
        mode,
        initialBatchSize,
      );
      let duration = 0;
      let nextPaint = 0;
      let batches: RowBatches | undefined;
      let columns: string[] | undefined;
      while (pending.current === request) {
        if (response.stale) {
          setResult(undefined);
          return;
        }
        if (!response.success || !response.data) {
          throw new Error(response.error || "SQL execution failed.");
        }
        const page = response.data;
        if (!page.done && (!page.streaming || !page.rows.length)) {
          throw new Error("The cursor returned no rows before completion.");
        }
        duration += page.duration;
        columns ??= page.columns;
        if (page.streaming) {
          batches ??= new RowBatches();
          batches.append(page.rows);
        }
        // Render the first and last batches immediately, coalesce progress on fast reads.
        if (page.done || performance.now() >= nextPaint) {
          nextPaint = performance.now() + 50;
          setResult({
            ...page,
            columns,
            rows: batches ? [] : page.rows,
            duration,
            runId,
            mode,
            batches,
          });
        }
        if (page.done) {
          if (mode !== "explain") {
            record(text);
          }
          return;
        }
        response = await readQuery(target, runId, batchSize);
      }
    } catch (failure) {
      if (pending.current === request) {
        const message =
          failure instanceof Error ? failure.message : String(failure);
        setResult(undefined);
        if (message.startsWith("AbortError:")) {
          setNotice("Stopped");
        } else {
          setError(message);
        }
        void stopQuery(target, runId).catch(() => {});
      }
    } finally {
      if (pending.current === request) {
        pending.current = undefined;
        setRunning(false);
        setStopping(false);
      }
    }
  }

  async function stop() {
    const current = pending.current;
    if (!current || stopping) {
      return;
    }
    setStopping(true);
    try {
      // Only the original response can confirm an interruption. A live write
      // may have committed while the cancellation request was on its way.
      const response = await stopQuery(current.target, current.runId);
      if (!response.success) {
        throw new Error(response.error);
      }
    } catch {
      if (pending.current === current) {
        setStopping(false);
        setNotice("Could not confirm Stop. Waiting for the query.");
      }
    }
  }

  return {
    available,
    running,
    stopping,
    result,
    error,
    notice,
    setNotice,
    run,
    stop,
  };
}
