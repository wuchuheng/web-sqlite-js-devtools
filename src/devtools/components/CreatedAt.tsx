import { FiClock } from "react-icons/fi";
import { useInspectedWindowRequest } from "../hooks/useInspectedWindowRequest";
import type { OpfsScope } from "../services/databaseService";
import { getCreationTimes } from "../services/fileSnapshot";
import { databaseId } from "../utils/databaseNames";
import { formatTimestamp } from "../utils/timestampFormatting";

export function useCreationTimes(scope?: OpfsScope | null) {
  return useInspectedWindowRequest(
    () => getCreationTimes(scope!),
    [scope && databaseId(scope.target), scope?.activeFile],
    null,
    { enabled: !!scope },
  );
}

export function CreatedAt({
  times,
  version,
}: {
  times: ReturnType<typeof useCreationTimes>;
  version: string;
}) {
  const { data, isLoading, error } = times;
  const value = !isLoading && !error && data?.get(version);
  return (
    <small className="db-created">
      <FiClock aria-hidden="true" /> Created{" "}
      {value ? (
        <time dateTime={value} title={value}>
          {formatTimestamp(value)}
        </time>
      ) : (
        <span title={error || "Creation time unavailable"}>
          {isLoading ? "…" : "—"}
        </span>
      )}
    </small>
  );
}
