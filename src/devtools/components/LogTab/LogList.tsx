import { useState } from "react";
import { FiArrowUpRight, FiCopy } from "react-icons/fi";
import type { Activity } from "./activity";

interface Props {
  rows: Activity[];
  threshold: number;
  send: (sql: string) => void;
}

export function LogList({ rows, threshold, send }: Props) {
  const [copied, setCopied] = useState<{
    entry: Activity["entry"];
    text: string;
  }>();
  async function copy(entry: Activity["entry"], sql: string) {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied({ entry, text: "Copied" });
    } catch {
      setCopied({ entry, text: "Copy failed" });
    }
  }
  return (
    <ol className="monitor-list">
      {rows.map(
        (
          {
            entry,
            sql,
            details,
            duration,
            transaction,
            parameters,
            error,
            source,
          },
          i,
        ) => {
          const time = new Date(entry.timestamp);
          const slow = duration !== undefined && duration >= threshold;
          return (
            <li key={i} className={error ? "is-error" : slow ? "is-slow" : ""}>
              <div className="monitor-meta">
                <time title={time.toLocaleString()}>
                  {time.toTimeString().slice(0, 8)}.
                  {String(time.getMilliseconds()).padStart(3, "0")}
                </time>
                <span className="monitor-level">{entry.level}</span>
                {source !== "Unknown" && <span>{source}</span>}
                {transaction && (
                  <span className="monitor-txn">
                    {transaction === "Txn"
                      ? "Transaction"
                      : "Txn " + transaction}
                  </span>
                )}
                {duration !== undefined && (
                  <span className="monitor-duration">
                    {slow && "Slow · "}
                    {duration.toFixed(2)} ms
                  </span>
                )}
                {sql && (
                  <div className="monitor-actions">
                    <button
                      type="button"
                      title="Copy SQL"
                      onClick={() => copy(entry, sql)}
                    >
                      <FiCopy />
                      {copied?.entry === entry ? copied.text : "Copy SQL"}
                    </button>
                    <button
                      type="button"
                      title="Open SQL in the console without executing it"
                      onClick={() => send(sql)}
                    >
                      <FiArrowUpRight />
                      Open in editor
                    </button>
                  </div>
                )}
              </div>
              {sql && <pre>{sql}</pre>}
              {details && <div className="monitor-details">{details}</div>}
              {parameters && (
                <div className="monitor-params">
                  Parameters <code>{parameters}</code>
                </div>
              )}
            </li>
          );
        },
      )}
    </ol>
  );
}
