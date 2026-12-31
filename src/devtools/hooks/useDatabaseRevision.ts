import { useSyncExternalStore } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import {
  selectedRevision,
  subscribeToLogs,
} from "../services/inspectionSession";

/** Only the selected connection can invalidate the visible explorer. */
export function useDatabaseRevision(
  target?: DatabaseTarget | null,
  table?: string | null,
) {
  return useSyncExternalStore(subscribeToLogs, () =>
    selectedRevision(target, table),
  );
}
