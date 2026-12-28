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
        detached: "Reconnecting to the inspected page…",
        error: "Unable to inspect this page",
        ready: "No open databases",
      }[status];
  return (
    <div className="db-welcome">
      <div>
        <img width="40" height="40" src="./img/logo.svg" alt="" />
        <h1 role="status">{title}</h1>
        {state && <DatabaseList databases={state.databases} />}
        {state && (
          <div
            className="db-empty-motion"
            aria-hidden={!!state.databases.length || undefined}
          >
            <div>
              <p>
                {state.error
                  || (failed
                    ? "Reload the inspected page if the connection does not return."
                    : "Databases appear here as the page opens them.")}
              </p>
            </div>
          </div>
        )}
        {failed && (
          <button type="button" className="db-action" onClick={retry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
};
