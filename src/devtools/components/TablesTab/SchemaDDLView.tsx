import { useState } from "react";
import { Highlight, themes } from "prism-react-renderer";
import { FiCopy } from "react-icons/fi";

export const SchemaDDLView = ({ ddl }: { ddl: string }) => {
  const [status, setStatus] = useState("");
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ddl);
      setStatus("Copied");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = ddl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      try {
        textarea.select();
        setStatus(document.execCommand("copy") ? "Copied" : "Copy failed");
      } catch {
        setStatus("Copy failed");
      } finally {
        textarea.remove();
      }
    }
  };
  return (
    <div className="db-ddl">
      <button
        type="button"
        className="db-action"
        onClick={handleCopy}
        disabled={!ddl}
      >
        <FiCopy /> Copy DDL
      </button>
      <span role="status">{status}</span>
      <Highlight
        theme={
          chrome.devtools.panels?.themeName === "dark"
            ? themes.vsDark
            : themes.github
        }
        code={ddl || "-- No DDL available"}
        language="sql"
      >
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre>
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
};
