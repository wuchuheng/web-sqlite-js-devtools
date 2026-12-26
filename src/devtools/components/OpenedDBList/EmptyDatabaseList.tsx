import { SiSqlite } from "react-icons/si";
import type { TabState } from "@/shared/messages";

interface EmptyDatabaseListProps {
  status: TabState["status"];
  retry: () => void;
}

export const EmptyDatabaseList = ({
  status,
  retry,
}: EmptyDatabaseListProps) => {
  const detached = status === "detached";
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center h-full p-8 text-center"
    >
      <SiSqlite className="text-primary-600 text-6xl mb-6" />
      <h1 className="text-2xl font-semibold text-gray-700 mb-2">
        {status === "ready"
          ? "No open databases"
          : detached
            ? "Document unavailable"
            : "Waiting for web-sqlite-js"}
      </h1>
      <p className="text-gray-500 text-sm mb-6">
        {detached
          ? "Waiting for the inspected page to reconnect."
          : "Databases will appear here as the page opens them."}
      </p>
      {detached && (
        <button
          type="button"
          className="text-primary-600 underline"
          onClick={retry}
        >
          Retry
        </button>
      )}
    </div>
  );
};
