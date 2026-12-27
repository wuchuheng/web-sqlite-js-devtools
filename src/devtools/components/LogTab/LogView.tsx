import { useMemo, useState } from "react";
import {
  FiActivity,
  FiDownload,
  FiPause,
  FiPlay,
  FiTrash2,
} from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import {
  clearLogs,
  logLimit,
  setLogLimit,
  logLimits,
} from "../../services/inspectionSession";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useLogStreaming, type LogEntry } from "../../hooks/useLogStreaming";
import { databaseId } from "../../utils/databaseNames";
import { activity, matches, type Filters } from "./activity";
import { downloadBlob } from "../../services/download";
import { exportLogs } from "./exportLogs";
import { LogFilter } from "./LogFilter";
import { LogList } from "./LogList";
import "./monitor.css";

const defaults: Filters = {
  category: "All",
  source: "",
  level: "",
  threshold: 100,
  search: "",
};

export const LogView = () => {
  const { target } = useDatabases();
  const navigate = useNavigate();
  const { logs } = useLogStreaming(target);
  const [paused, setPaused] = useState<LogEntry[]>();
  const [filters, setFilters] = useState(defaults);
  const [migration, setMigration] = useState("");
  const entries = paused ?? logs;
  const versions = Array.from(
    new Set(
      entries.flatMap((entry) => (entry.migration ? [entry.migration] : [])),
    ),
  ).reverse();
  const version = versions.includes(migration) ? migration : "";
  const rows = useMemo(() => entries.map(activity).reverse(), [entries]);
  const visible = rows.filter(
    (row) =>
      (!version || row.entry.migration === version) && matches(row, filters),
  );

  if (!target) {
    return null;
  }
  return (
    <section className="sql-monitor" aria-label="SQL monitor">
      <div className="monitor-bar">
        <b>Connection log</b>
        <strong data-live={!paused}>
          <i />
          {paused ? "Paused" : "Live"}
        </strong>
        <span>
          {visible.length} of {rows.length} events
        </span>
        <select
          aria-label="Migration version"
          value={version}
          onChange={(e) => setMigration(e.target.value)}
        >
          <option value="">All versions</option>
          {versions.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <label>
          Keep{" "}
          <select
            aria-label="Log retention"
            value={logLimit()}
            onChange={(event) => {
              const limit = Number(event.target.value);
              setLogLimit(limit);
              setPaused((previous) => previous?.slice(-limit));
            }}
          >
            {logLimits.map((limit) => (
              <option key={limit} value={limit}>
                {limit}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!visible.length}
          title="Download matching events. SQL and parameters may contain sensitive data."
          onClick={() =>
            downloadBlob(
              exportLogs(visible.map((row) => row.entry)),
              "connection-log.json",
            )
          }
        >
          <FiDownload /> Export JSON
        </button>
        <button
          type="button"
          onClick={() => setPaused(paused ? undefined : logs)}
        >
          {paused ? <FiPlay /> : <FiPause />}
          {paused ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          disabled={!rows.length}
          onClick={() => {
            clearLogs(target);
            if (paused) {
              setPaused([]);
            }
          }}
        >
          <FiTrash2 />
          Clear
        </button>
      </div>
      <LogFilter
        filters={filters}
        update={(patch) => setFilters({ ...filters, ...patch })}
      />
      {visible.length ? (
        <LogList
          rows={visible}
          threshold={filters.threshold}
          send={(sql) =>
            navigate("/openedDB/" + databaseId(target) + "/query", {
              state: { sql },
            })
          }
        />
      ) : (
        <div className="monitor-empty">
          <FiActivity size={22} />
          {rows.length ? (
            <>
              No matching events.
              <button
                type="button"
                onClick={() => {
                  setFilters(defaults);
                  setMigration("");
                }}
              >
                Reset filters
              </button>
            </>
          ) : paused ? (
            "Resume to see new statements."
          ) : (
            "Run SQL in the app or console to see activity here."
          )}
        </div>
      )}
    </section>
  );
};
