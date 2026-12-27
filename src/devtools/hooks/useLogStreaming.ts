import { useSyncExternalStore } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import {
  selectedLogs,
  subscribeToLogs,
  type SessionLog,
} from "../services/inspectionSession";

export type LogEntry = SessionLog;

export const useLogStreaming = (target?: DatabaseTarget | null) => {
  const logs = useSyncExternalStore(subscribeToLogs, () =>
    selectedLogs(target),
  );
  return { logs, isLoading: !target };
};
