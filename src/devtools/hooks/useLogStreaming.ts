import { useSyncExternalStore } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import {
  selectedLogs,
  subscribeToLogs,
  type SessionLog,
} from "../services/inspectionSession";

export type LogEntry = SessionLog;

// Store every event immediately, but redraw the live list at most once per frame.
function subscribeToLogFrames(notify: () => void) {
  let frame: number | undefined;
  const unsubscribe = subscribeToLogs(() => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      notify();
    });
  });
  return () => {
    unsubscribe();
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
    }
  };
}

export const useLogStreaming = (target?: DatabaseTarget | null) => {
  const logs = useSyncExternalStore(subscribeToLogFrames, () =>
    selectedLogs(target),
  );
  return { logs, isLoading: !target };
};
