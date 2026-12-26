import { monitorAndNotifyBackground } from "../shared/web-sqlite/monitor";

let stop = monitorAndNotifyBackground();
window.addEventListener("pagehide", () => stop());
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    stop = monitorAndNotifyBackground();
  }
});
