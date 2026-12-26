import React from "react";
import ReactDOM from "react-dom/client";
import { DevTools } from "./DevTools";
import "./index.css";

// Only the visible panel owns an inspection session.
if (window.location.pathname === "/devtools.html") {
  chrome.devtools.panels.create("SQLite", "", "panel.html");
} else {
  ReactDOM.createRoot(document.getElementById("app") as HTMLElement).render(
    <React.StrictMode>
      <DevTools />
    </React.StrictMode>,
  );
}
