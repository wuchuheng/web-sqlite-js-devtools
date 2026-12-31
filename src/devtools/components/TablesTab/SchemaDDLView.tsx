import { useState } from "react";
import { FiCopy } from "react-icons/fi";
import { SqlText } from "../../utils/sqlHighlighter";

export const SchemaDDLView = ({ ddl }: { ddl: string }) => {
  const [status, setStatus] = useState("");
  const handleCopy = async () => {
    setStatus(await copyText(ddl));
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
      <pre>
        <SqlText sql={ddl || "-- No DDL available"} />
      </pre>
    </div>
  );
};

export async function copyText(ddl: string) {
  try {
    await navigator.clipboard.writeText(ddl);
    return "Copied";
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = ddl;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    (document.querySelector("dialog[open]") ?? document.body).appendChild(
      textarea,
    );
    try {
      textarea.select();
      return document.execCommand("copy") ? "Copied" : "Copy failed";
    } catch {
      return "Copy failed";
    } finally {
      textarea.remove();
    }
  }
}
