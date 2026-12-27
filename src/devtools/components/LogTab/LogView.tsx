import { useMemo, useState } from "react";
import { FiActivity, FiPause, FiPlay, FiTrash2 } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { clearLogs } from "../../services/inspectionSession";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useLogStreaming, type LogEntry } from "../../hooks/useLogStreaming";
import { databaseId } from "../../utils/databaseNames";
import { activity, matches, type Filters } from "./activity";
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
