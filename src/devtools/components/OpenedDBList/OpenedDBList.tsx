import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { DatabaseList } from "./DatabaseList";

export const OpenedDBList = () => {
  const { state, retry } = useDatabases();
  const status = state?.status;
  const failed = status === "error" || status === "detached";
  const title = !status
    ? "Connecting…"
    : {
        connected: "Open databases",
        absent: "Waiting for Web SQLite",
        detached: "Document unavailable",
        error: "Unable to inspect this page",
        ready: "No open databases",
      }[status];
  return (
    <div className="db-welcome">
      <div>
        <img width="40" height="40" src="/img/logo.svg" alt="" />
        <h1 role="status">{title}</h1>
        {state
          && (state.databases.length ? (
            <DatabaseList databases={state.databases} />
          ) : (
            <p>
              {state.error
                || (failed
                  ? "Waiting for the inspected page to reconnect."
                  : "Databases appear here as the page opens them.")}
            </p>
          ))}
        {failed && (
          <button type="button" className="db-action" onClick={retry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
};
