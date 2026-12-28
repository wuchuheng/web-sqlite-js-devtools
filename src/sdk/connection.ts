import {
  type ExecuteRequest,
  installPanelBridge,
  StaleDocumentError,
} from "../devtools/bridge/inspectedWindow";
import type {
  ChangeMessage,
  LogEntryMessage,
  TabState,
} from "../shared/messages";
import { operations, portName } from "./operations";

type Reply = { id: number; result?: unknown; error?: string; stale?: boolean };
let port: chrome.runtime.Port | undefined;
let sequence = 0;
const pending = new Map<number, (reply: Reply) => void>();

installPanelBridge({
  subscribe(onState, onLog, onChange) {
    const channel = chrome.runtime.connect({ name: portName });
    port = channel;
    channel.onMessage.addListener(
      (message: Reply | TabState | LogEntryMessage | ChangeMessage) => {
        if (port !== channel) {
          return;
        }
        if ("id" in message) {
          pending.get(message.id)?.(message);
        } else if (!("type" in message)) {
          onState(message);
        } else if (message.type === "changed") {
          onChange(message);
        } else {
          onLog(message);
        }
      },
    );
    function detach() {
      if (port !== channel) {
        return;
      }
      port = undefined;
      for (const [id, finish] of pending) {
        finish({ id, error: "Offscreen document disconnected.", stale: true });
      }
    }
    channel.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (port !== channel) {
        return;
      }
      detach();
      onState({
        tabId: -1,
        status: "detached",
        docs: [],
        databases: [],
        error,
      });
    });
    return () => {
      detach();
      channel.disconnect();
    };
  },
  async execute<Args extends unknown[], Result>({
    func,
    args,
    options,
  }: ExecuteRequest<Args, Result>): Promise<Result> {
    const channel = port;
    const database = options?.database;
    if (!channel || !database) {
      throw new StaleDocumentError("Offscreen document unavailable.");
    }
    const operation = Object.entries(operations).find(([, fn]) =>
      Object.is(fn, func),
    )?.[0];
    if (!operation) {
      throw new Error("Unsupported Web SQLite operation.");
    }
    const id = ++sequence;
    return new Promise<Result>((resolve, reject) => {
      // Never retry a write if its reply was lost.
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(
            "No reply from the offscreen document. Check the result before retrying.",
          ),
        );
      }, 60_000);
      pending.set(id, (reply) => {
        clearTimeout(timer);
        pending.delete(id);
        if (reply.stale) {
          reject(new StaleDocumentError(reply.error));
        } else if (reply.error) {
          reject(new Error(reply.error));
        } else {
          resolve(reply.result as Result);
        }
      });
      try {
        channel.postMessage({ id, operation, args: args ?? [], database });
      } catch (error) {
        pending.get(id)?.({ id, error: String(error) });
      }
    });
  },
});
