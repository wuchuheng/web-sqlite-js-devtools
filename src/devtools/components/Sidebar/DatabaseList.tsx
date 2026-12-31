import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FiChevronRight, FiDatabase, FiMoreHorizontal } from "react-icons/fi";
import type { DatabaseTarget } from "@/shared/messages";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import {
  getDatabaseOverview,
  getTableCounts,
  type TableCounts,
} from "../../services/databaseService";
import {
  databaseId,
  databaseLabel,
  databaseName,
  databaseTooltip,
} from "../../utils/databaseNames";
import { DatabaseRows } from "../Shared/DatabaseRows";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectPath } from "../TablesTab/explorer";
import { ObjectTree } from "./ObjectTree";
export { categories } from "./ObjectTree";

interface DatabaseListProps {
  search: string;
  manual: number;
}

interface DatabaseBranchProps extends DatabaseListProps {
  db: DatabaseTarget;
  active: boolean;
  initiallyOpen: boolean;
  leaving: boolean;
}

function DatabaseBranch({
  db,
  active,
  initiallyOpen,
  leaving,
  search,
  manual,
}: DatabaseBranchProps) {
  const id = databaseId(db);
  const label = databaseLabel(db);
  const group = useId();
  const [expanded, setExpanded] = useState(active || initiallyOpen);
  const explorer = useExplorer();
  const overview = useInspectedWindowRequest(
    () => getDatabaseOverview(db, expanded),
    [id, expanded, manual],
    null,
    { enabled: !active && !leaving },
  );
  // Count only after the explorer has accepted the current catalog.
  const catalog =
    active && expanded && !leaving && !explorer.loading && !explorer.error
      ? explorer.objects
      : null;
  const live = active && expanded && explorer.autoRefresh;
  const revision = useDatabaseRevision(live ? db : null);
  const previous = useRef<TableCounts | null>(null);
  const badges = useInspectedWindowRequest(
    async () => {
      const last =
        previous.current?.objects === catalog ? previous.current : undefined;
      if (last && !live) {
        return { success: true, data: last };
      }
      return getTableCounts(db, catalog!, last);
    },
    [id, catalog, revision],
    null,
    { enabled: !!catalog },
  );
  // Reuse only responses accepted by the request hook's generation check.
  useEffect(() => {
    previous.current = badges.error ? null : badges.data;
  }, [badges.data, badges.error]);
  useEffect(() => {
    if (active) {
      setExpanded(true);
    }
  }, [active]);

  const objects = active ? explorer.objects : (overview.data?.objects ?? []);
  const error = active ? explorer.error : overview.error;
  const loading = active ? explorer.loading : overview.isLoading;
  const info = active ? explorer.info : overview;
  const counts = active ? badges : overview;
  const version = info.error
    ? "Unknown"
    : (info.data?.version ?? (info.isLoading ? "…" : "Unknown"));
  return (
    <>
      <div
        className="db-branch"
        aria-current={active ? "true" : undefined}
        onContextMenu={
          active
            ? (event) => {
                event.preventDefault();
                explorer.setDatabaseMenu({
                  id,
                  x: event.clientX,
                  y: event.clientY,
                });
              }
            : undefined
        }
      >
        <button
          type="button"
          aria-label={(expanded ? "Collapse " : "Expand ") + label}
          aria-controls={group}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              setExpanded(event.key === "ArrowRight");
            }
          }}
        >
          <FiChevronRight />
        </button>
        <Link
          to={objectPath(id)}
          title={databaseTooltip(db)}
          aria-label={label}
          aria-current={active ? "true" : undefined}
          onClick={(event) => {
            if (active) {
              event.preventDefault();
              setExpanded(true);
            }
          }}
        >
          <FiDatabase />
          <span>{databaseName(db)}</span>
          <code title={info.error ?? version}>{version}</code>
          {db.source && <small>{db.source}</small>}
        </Link>
        {active && !leaving && (
          <button
            className="db-icon"
            title="Database actions"
            aria-label={"Database actions for " + label}
            aria-haspopup="dialog"
            onClick={(event) => {
              const { left, bottom } =
                event.currentTarget.getBoundingClientRect();
              explorer.setDatabaseMenu({ id, x: left, y: bottom });
            }}
          >
            <FiMoreHorizontal />
          </button>
        )}
      </div>
      <div
        id={group}
        className="db-children"
        data-expanded={expanded}
        ref={(element) => {
          if (element) {
            element.inert = !expanded;
          }
        }}
      >
        <div>
          <div className="db-tree">
            {error ? (
              <div role="alert" className="db-alert">
                {error}{" "}
                <button
                  type="button"
                  onClick={active ? explorer.refresh : overview.reload}
                >
                  Retry
                </button>
              </div>
            ) : (
              <ObjectTree
                id={id}
                objects={objects}
                selected={active ? explorer.selected : undefined}
                counts={
                  !counts.error && counts.data?.objects === objects
                    ? counts.data.counts
                    : undefined
                }
                search={search}
                loading={loading}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export const DatabaseList = ({ search, manual }: DatabaseListProps) => {
  const { state, target } = useDatabases();
  return (
    <nav className="db-list" aria-label="Database tree">
      <DatabaseRows databases={state?.databases}>
        {(db, index, leaving) => (
          <DatabaseBranch
            db={db}
            leaving={leaving}
            active={db === target}
            initiallyOpen={index < 2}
            search={search}
            manual={manual}
          />
        )}
      </DatabaseRows>
      <div
        className="db-empty-motion"
        aria-hidden={state?.status !== "ready" || undefined}
      >
        <div>
          <div className="db-tree-hint">No open databases</div>
        </div>
      </div>
      {state?.status === "absent" && (
        <div className="db-tree-hint">Waiting for Web SQLite</div>
      )}
      {state?.docs
        .filter((doc) => doc.status === "error")
        .map((doc) => (
          <div role="alert" key={doc.documentId} className="db-alert">
            Frame {doc.frameId} · {doc.error || "Inspection failed"}
          </div>
        ))}
    </nav>
  );
};
