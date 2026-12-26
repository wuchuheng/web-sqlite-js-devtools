import { useSyncExternalStore } from "react";
import type { DatabaseTarget, LogEntryMessage } from "@/shared/messages";
import { selectedLogs, subscribeToLogs } from "../services/inspectionSession";

export type LogEntry = LogEntryMessage;

export const useLogStreaming = (target?: DatabaseTarget | null) => {
  const logs = useSyncExternalStore(subscribeToLogs, () =>
    selectedLogs(target),
  );
  return { logs, isLoading: !target };
};
