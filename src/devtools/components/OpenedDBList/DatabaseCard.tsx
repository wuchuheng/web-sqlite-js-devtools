import { useId } from "react";
import { Link } from "react-router-dom";
import { FiChevronRight, FiDatabase } from "react-icons/fi";
import type { DatabaseTarget } from "@/shared/messages";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import {
  activeVersion,
  getDatabaseSummary,
} from "../../services/databaseService";
import {
  databaseId,
  databaseLabel,
  databaseTooltip,
} from "../../utils/databaseNames";
import { formatFileSize } from "../../utils/formatFileSize";
import { CreatedAt, useCreationTimes } from "../CreatedAt";
import { objectPath } from "../TablesTab/explorer";

export const DatabaseCard = ({
  database,
  leaving,
}: {
  database: DatabaseTarget;
  leaving: boolean;
}) => {
  const id = databaseId(database);
  const label = databaseLabel(database);
  const details = useId();
  const { data, error } = useInspectedWindowRequest(
    () => getDatabaseSummary(database),
    [id],
    null,
    { enabled: !leaving },
  );
  const times = useCreationTimes(
    !leaving && data ? { ...data, target: database } : null,
  );
  return (
    <Link
      className="db-choice"
      to={objectPath(id)}
      aria-label={`Open database ${label}`}
      aria-describedby={details}
    >
      <FiDatabase aria-hidden="true" />
      <div id={details}>
        <div className="db-choice-name">
          <strong title={databaseTooltip(database)}>{label}</strong>
          {data && (
            <code title={`Current migration · ${data.activeFile}`}>
              {activeVersion(data.activeFile)}
              {data.activeFile.endsWith(".dev.sqlite3") && " Dev"}
            </code>
          )}
        </div>
        <div className="db-choice-info">
          {data ? (
            <>
              <CreatedAt
                times={times}
                version={
                  data.metadataFile === "metadata.sqlite3" ? "0.0.0" : "default"
                }
              />
              {data.size !== undefined && (
                <small title={`${data.activeFile} · ${data.size} bytes`}>
                  {formatFileSize(data.size)}
                </small>
              )}
            </>
          ) : error ? (
            "Details unavailable"
          ) : (
            "Reading details…"
          )}
        </div>
      </div>
      <FiChevronRight aria-hidden="true" />
    </Link>
  );
};
