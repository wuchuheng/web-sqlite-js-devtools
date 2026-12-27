import { useState } from "react";
import { FiArrowUpRight, FiCopy, FiGitBranch } from "react-icons/fi";
import { SqlText } from "../../utils/sqlHighlighter";
import type { Activity } from "./activity";

// New events prepend to the list. Keep the memoized SQL attached to its event.
const keys = new WeakMap<Activity["entry"], number>();
let nextKey = 0;
function eventKey(entry: Activity["entry"]) {
  if (!keys.has(entry)) {
    keys.set(entry, ++nextKey);
  }
  return keys.get(entry);
}

interface Props {
  rows: Activity[];
  threshold: number;
  send: (sql: string) => void;
}

export function LogList({ rows, threshold, send }: Props) {
  const [expanded, setExpanded] = useState<Activity["entry"]>();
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
        ({
          entry,
          sql,
          details,
          duration,
          transaction,
          parameters,
          error,
          source,
        }) => {
          const time = new Date(entry.timestamp);
          const slow = duration !== undefined && duration >= threshold;
          if (entry.previousMigration) {
            return (
              <li key={eventKey(entry)} className="monitor-switch">
                <time>{time.toTimeString().slice(0, 8)}</time>
                <FiGitBranch /> Migration{" "}
                <b>
                  {entry.previousMigration} → {entry.migration}
                </b>
              </li>
            );
          }
          return (
            <li
              key={eventKey(entry)}
              className={error ? "is-error" : slow ? "is-slow" : ""}
            >
              <div className="monitor-meta">
                <time title={time.toLocaleString()}>
                  {time.toTimeString().slice(0, 8)}.
                  {String(time.getMilliseconds()).padStart(3, "0")}
                </time>
                {entry.migration && (
                  <span className="monitor-version">{entry.migration}</span>
                )}
                <button
                  type="button"
                  aria-expanded={expanded === entry}
                  className="monitor-summary"
                  title={
                    expanded === entry
                      ? "Hide event details"
                      : "Show event details"
                  }
                  onClick={() =>
                    setExpanded(expanded === entry ? undefined : entry)
                  }
                >
                  <code>
                    {sql ? (
                      <SqlText sql={sql} inline />
                    ) : (
                      details || entry.level
                    )}
                  </code>
                </button>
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
                      aria-label="Copy SQL"
                      onClick={() => copy(entry, sql)}
                    >
                      <FiCopy />
                      {copied?.entry === entry ? copied.text : null}
                    </button>
                    <button
                      type="button"
                      aria-label="Open in editor"
                      title="Open SQL in the console without executing it"
                      onClick={() => send(sql)}
                    >
                      <FiArrowUpRight />
                    </button>
                  </div>
                )}
              </div>
              <div hidden={expanded !== entry} className="monitor-event">
                <div className="monitor-meta">
                  <span className="monitor-level">{entry.level}</span>
                  {source !== "Unknown" && <span>{source}</span>}
                  {transaction && (
                    <span className="monitor-txn">
                      {transaction === "Txn"
                        ? "Transaction"
                        : "Txn " + transaction}
                    </span>
                  )}
                </div>
                {sql && expanded === entry && (
                  <pre>
                    <SqlText sql={sql} />
                  </pre>
                )}
                {details && <div className="monitor-details">{details}</div>}
                {parameters && (
                  <div className="monitor-params">
                    Parameters <code>{parameters}</code>
                  </div>
                )}
              </div>
            </li>
          );
        },
      )}
    </ol>
  );
}
