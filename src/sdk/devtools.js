// Run only in the host's DevTools page. A normal inspected tab has a positive ID.
if (!(chrome.devtools.inspectedWindow.tabId > 0)) {
  const target = chrome.runtime.getURL(
    document.currentScript.dataset.offscreen,
  );
  chrome.devtools.inspectedWindow.eval("location.href", (url, error) => {
    if (!error && url === target) {
      chrome.devtools.panels.create(
        "SQLite",
        "",
        "web-sqlite-devtools/panel.html",
      );
    }
  });
}
