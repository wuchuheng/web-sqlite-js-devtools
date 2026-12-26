import { initRouter } from "@/messaging/core";
import { startDiscovery } from "./discovery";

initRouter();
startDiscovery();

const OFFSCREEN_PATH = "offscreen.html";

/**
 * 1. Check if offscreen document already exists
 * 2. Create offscreen document if not present
 * 3. Handle errors with retry in dev mode
 *
 * @remarks
 * Offscreen document used for log storage and WASM execution.
 * Retries after 2 seconds in dev mode if initial setup fails.
 */
async function setupOffscreen() {
  try {
    if (await chrome.offscreen.hasDocument()) {
      return;
    }

    const url = chrome.runtime.getURL(OFFSCREEN_PATH);
    console.log("[Background] Creating offscreen document with URL:", url);

    await chrome.offscreen.createDocument({
      url,
      // @ts-expect-error Offscreen reasons string literals missing in current @types/chrome
      reasons: ["LOCAL_STORAGE", "WORKERS"],
      justification:
        "Database storage (SQLite) and WASM execution for log management",
    });
    console.log("[Background] Offscreen document created successfully");
  } catch (err) {
    console.error(
      "[Background] CRITICAL: Failed to setup offscreen document:",
      err,
    );
    // In dev mode, the page might fail to load if the dev server is still starting.
    // We can try to retry after a short delay.
    // @ts-ignore
    if (import.meta.env.DEV) {
      console.log("[Background] Retrying offscreen setup in 2 seconds...");
      setTimeout(setupOffscreen, 2000);
    }
  }
}

if (import.meta.env.DEV) {
  setTimeout(setupOffscreen, 1000);
} else {
  void setupOffscreen();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "request") {
    void setupOffscreen();
  }
});
