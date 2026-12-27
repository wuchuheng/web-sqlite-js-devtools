import { useRef, useState } from "react";
import { FiArrowRight, FiCopy, FiDatabase, FiEye } from "react-icons/fi";
import type { ReleaseInfo } from "@/devtools/services/databaseService";
import { releaseConfig, versionLabel } from "./versions";

function SqlBlock({
  title,
  text,
  optional,
}: {
  title: string;
  text?: string | null;
  optional?: boolean;
}) {
  const [message, setMessage] = useState("");
  const content = useRef<HTMLPreElement>(null);
  const copy = async () => {
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      if (!content.current) {
        return;
      }
      const range = document.createRange();
      range.selectNodeContents(content.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setMessage("Text selected. Use your copy shortcut.");
    }
  };
  return (
    <section className="migration-code">
      <div>
        <h3>{title}</h3>
        {optional && <span>Optional</span>}
        <span role="status">{message}</span>
        {text && (
          <button
            type="button"
            className="db-icon"
            aria-label={"Copy " + title}
            title={"Copy " + title}
            onClick={copy}
          >
            <FiCopy />
          </button>
        )}
      </div>
      {text ? (
        <pre ref={content}>{text}</pre>
      ) : (
        <p>
          {optional ? "No seed SQL configured." : "No migration SQL recorded."}
        </p>
      )}
    </section>
  );
}

type DetailsProps = {
  entries: ReleaseInfo[];
  selected: ReleaseInfo;
  file?: string;
  preview?: () => void;
  storageError?: string | null;
};

export function VersionDetails({
  entries,
  selected,
  file,
  preview,
  storageError,
}: DetailsProps) {
  const [format, setFormat] = useState("SQL");
  const index = entries.indexOf(selected);
  const label = versionLabel(selected, index);
  const initial = label === "Default";
  const config = initial ? undefined : releaseConfig(selected);
  return (
    <article className="migration-details" key={selected.version}>
      <div className="migration-detail-heading">
        <div className="migration-step">
          {index > 0 && (
            <>
              <code>{entries[index - 1].version}</code>
              <FiArrowRight aria-label="to" />
            </>
          )}
          <strong>{selected.version}</strong>
          <span data-mode={label}>{label}</span>
        </div>
        <button
          type="button"
          className="db-action"
          onClick={preview}
          disabled={!preview}
          title={file ? "Preview " + file : "Preview unavailable"}
        >
          <FiEye /> Preview data
        </button>
      </div>
      <div className="migration-options">
        {file && (
          <code>
            <FiDatabase />
            {file}
          </code>
        )}
        {config && (
          <div
            className="migration-format"
            role="group"
            aria-label="Migration format"
          >
            {["SQL", "Config"].map((option) => (
              <button
                type="button"
                key={option}
                aria-pressed={option === format}
                onClick={() => setFormat(option)}
              >
                {option}
              </button>
            ))}
          </div>
        )}
      </div>
      {storageError && <p role="alert">{storageError}</p>}
      {initial ? (
        <section className="migration-base">
          <h3>Default database</h3>
          <p>
            Web SQLite reserves <code>{selected.version}</code> for the initial
            database. It has no migration or seed SQL. Apps can write data
            before the first migration.
          </p>
        </section>
      ) : config && format === "Config" ? (
        <SqlBlock key="config" title="ReleaseConfig" text={config} />
      ) : (
        <>
          <SqlBlock title="Migration SQL" text={selected.migrationSQL} />
          <SqlBlock title="Seed SQL" optional text={selected.seedSQL} />
        </>
      )}
    </article>
  );
}
