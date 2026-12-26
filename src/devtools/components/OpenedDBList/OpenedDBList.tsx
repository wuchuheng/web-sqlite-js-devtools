import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { LoadingSkeleton } from "./LoadingSkeleton";
import { EmptyDatabaseList } from "./EmptyDatabaseList";
import { ErrorState } from "./ErrorState";
import { Header } from "./Header";
import { DatabaseList } from "./DatabaseList";

export const OpenedDBList = () => {
  const { state, retry } = useDatabases();
  if (!state) {
    return <LoadingSkeleton />;
  }
  if (state.status === "error" && !state.databases.length) {
    return (
      <ErrorState
        error={state.error || "Unable to inspect this page."}
        retry={retry}
      />
    );
  }
  if (!state.databases.length) {
    return <EmptyDatabaseList status={state.status} retry={retry} />;
  }

  return (
    <div className="flex flex-col h-full">
      <Header count={state.databases.length} />
      {state.docs
        .filter((doc) => doc.status === "error")
        .map((doc) => (
          <p
            role="alert"
            key={doc.documentId}
            className="px-6 py-2 text-red-600"
          >
            Frame {doc.frameId} · {doc.error || "Inspection failed"}
            <button type="button" className="ml-2 underline" onClick={retry}>
              Retry
            </button>
          </p>
        ))}
      <DatabaseList databases={state.databases} />
    </div>
  );
};
