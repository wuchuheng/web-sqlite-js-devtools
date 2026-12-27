import { useLayoutEffect, useRef, useState } from "react";
import { FiCopy, FiDownload } from "react-icons/fi";
import { downloadBlob } from "../../services/download";
import { delimitedResults, jsonResults } from "./values";
import type { Result } from "./useQueryRun";

type Props = {
  result: Result;
  scroll: React.RefObject<HTMLDivElement>;
  copy: (text: string, notice?: string) => void;
};
export function ResultActions({ result, scroll, copy }: Props) {
  const { columns, batches, done } = result;
  const operation = useRef<AbortController>();
  const [progress, setProgress] = useState<number>();
  const [message, setMessage] = useState("");
  useLayoutEffect(() => () => operation.current?.abort(), []);

  async function save(format: "csv" | "json") {
    if (operation.current || !done) {
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setProgress(0);
    setMessage("");
    try {
      const file = batches
        ? await batches.export(columns, format, controller.signal, setProgress)
        : format === "csv"
          ? new Blob([delimitedResults(result, ",")], {
              type: "text/csv;charset=utf-8",
            })
          : new Blob([jsonResults(result)], { type: "application/json" });
      controller.signal.throwIfAborted();
      downloadBlob(file, "query-results." + format);
    } catch (error) {
      setMessage(
        controller.signal.aborted ? "Export cancelled" : String(error),
      );
    } finally {
      operation.current = undefined;
      setProgress(undefined);
    }
  }

  async function copyRows() {
    if (!batches) {
      copy(delimitedResults(result, "\t"));
      return;
    }
    const area = scroll.current;
    if (!area) {
      return;
    }
    // Only the header cells are sticky. The thead itself scrolls out of view.
    const top = area.querySelector("thead th")!.getBoundingClientRect().bottom;
    const bottom =
      area.getBoundingClientRect().top + area.clientTop + area.clientHeight;
    const visible = Array.from(
      area.querySelectorAll<HTMLTableRowElement>("tr[data-index]"),
    ).filter((row) => {
      const bounds = row.getBoundingClientRect();
      return bounds.bottom > top && bounds.top < bottom;
    });
    if (!visible.length) {
      return;
    }
    const from = Number(visible[0].dataset.index);
    const to = Number(visible.at(-1)!.dataset.index) + 1;
    try {
      const rows = await batches.range(from, to);
      if (scroll.current === area) {
        copy(
          delimitedResults({ columns, rows }, "\t"),
          "Copied rows " + (from + 1) + "–" + to,
        );
      }
    } catch (failure) {
      setMessage(String(failure));
    }
  }
  return (
    <div className="sql-actions">
      {message && <span role="status">{message}</span>}
      {progress !== undefined ? (
        <>
          <span role="status">Exporting {progress} rows…</span>
          <button
            className="sql-btn"
            type="button"
            onClick={() => operation.current?.abort()}
          >
            Cancel export
          </button>
        </>
      ) : (
        <>
          <button
            className="sql-btn"
            type="button"
            title={
              batches
                ? "Copy visible rows with all columns"
                : "Copy results as tab-separated text"
            }
            onClick={copyRows}
            disabled={!!batches && !batches.length}
          >
            <FiCopy />
            {batches ? "Copy visible" : "Copy"}
          </button>
          {(["csv", "json"] as const).map((format) => (
            <button
              key={format}
              className="sql-btn"
              type="button"
              title={
                done
                  ? "Download results as " + format.toUpperCase()
                  : "Available when streaming completes"
              }
              disabled={!done}
              onClick={() => save(format)}
            >
              <FiDownload />
              {format.toUpperCase()}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
