import { useLayoutEffect, useRef, useState } from "react";
import { FiGitBranch, FiRefreshCw, FiTool } from "react-icons/fi";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  getReleases,
  getStorage,
  type OpfsScope,
} from "@/devtools/services/databaseService";
import { DatabasePreview } from "../OPFSBrowser/DatabasePreview";
import { CreatedAt, useCreationTimes } from "../CreatedAt";
import { DevelopmentTools } from "./DevelopmentTools";
import { CompareSchema } from "./CompareSchema";
import { UpgradeNotice } from "./UpgradeNotice";
import { VersionDetails } from "./VersionDetails";
import { versionFile, versionLabel } from "./versions";
import "./migrations.css";
import "./release-tools.css";

export const MigrationTab = () => {
  const { target } = useDatabases();
  const revision = useDatabaseRevision(target);
  const history = useInspectedWindowRequest(
    () => getReleases(target),
    [target?.instanceId, revision],
    [],
    { enabled: !!target },
  );
  const storage = useInspectedWindowRequest(
    () => getStorage(target),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );
  const scope =
    target && storage.data && !storage.error
      ? { ...storage.data, target }
      : null;
  const times = useCreationTimes(scope);
  const [inspected, setInspected] = useState<string>();
  const [preview, setPreview] = useState<{ scope: OpfsScope; path: string }>();
  const [showTools, setShowTools] = useState(false);
  const [comparison, setComparison] = useState<{
    scope: OpfsScope;
    revision: number;
  }>();
  const [notice, setNotice] = useState("");

  const entries = history.data;
  const current = entries.at(-1);
  const selected =
    entries.find((entry) => entry.version === inspected) ?? current;
  const selectedButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    selectedButton.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [selected?.version]);

  if (!target) {
    return null;
  }
  if (history.unsupported) {
    return (
      <section className="release-tools">
        <UpgradeNotice feature="migration tools" />
      </section>
    );
  }

  const hasBase =
    entries.length > 0 && versionLabel(entries[0], 0) === "Default";
  const total = hasBase ? entries.length - 1 : entries.length;
  const ready = !history.isLoading && !history.error;
  const file =
    selected && scope ? versionFile(selected, scope.metadataFile) : undefined;
  const reload = () => {
    void history.reload();
    void storage.reload();
    void times.reload();
  };

  return (
    <section className="migrations" aria-label="Migrations">
      <div className="migration-heading">
        <FiGitBranch />
        <h2>Migration history</h2>
        {current && (
          <span>
            {total} {total === 1 ? "migration" : "migrations"}
          </span>
        )}
        {entries.length > 1 && (
          <button
            className="db-action"
            disabled={!ready || !scope || storage.isLoading}
            onClick={() => scope && setComparison({ scope, revision })}
          >
            Compare schema
          </button>
        )}
        <button
          type="button"
          className="db-icon"
          title="Refresh history"
          aria-label="Refresh history"
          onClick={reload}
          disabled={history.isLoading || storage.isLoading}
        >
          <FiRefreshCw />
        </button>
        <button
          type="button"
          className="db-icon"
          title="Development tools"
          aria-label="Development tools"
          aria-haspopup="dialog"
          disabled={!current || !ready}
          onClick={() => {
            setNotice("");
            setShowTools(true);
          }}
        >
          <FiTool />
        </button>
      </div>
      {history.error ? (
        <p className="migration-message" role="alert">
          {history.error}
        </p>
      ) : !current || !selected ? (
        <p className="migration-message" role="status">
          {history.isLoading
            ? "Reading versions…"
            : "No release history available."}
        </p>
      ) : (
        <>
          {notice && (
            <p className="migration-message" role="status">
              {notice}
            </p>
          )}
          <div className="migration-history">
            <div
              className="migration-timeline"
              role="group"
              aria-label="Database versions"
            >
              {entries
                .slice()
                .reverse()
                .map((entry, position) => (
                  <button
                    type="button"
                    key={entry.version}
                    ref={selected === entry ? selectedButton : undefined}
                    aria-current={selected === entry}
                    onClick={() => {
                      setInspected(
                        entry === current ? undefined : entry.version,
                      );
                      setNotice("");
                    }}
                  >
                    <i aria-hidden="true" />
                    <code>{entry.version}</code>
                    {entry === current && <span>Current</span>}
                    <small>
                      {versionLabel(entry, entries.length - position - 1)}
                    </small>
                  </button>
                ))}
            </div>
            <VersionDetails
              entries={entries}
              selected={selected}
              created={
                scope && <CreatedAt times={times} version={selected.version} />
              }
              file={file}
              storageError={storage.error}
              preview={
                scope && file && ready && !storage.error && !storage.isLoading
                  ? () =>
                      setPreview({ scope, path: scope.directory + "/" + file })
                  : undefined
              }
            />
          </div>
          {showTools && (
            <DevelopmentTools
              target={target}
              entries={entries}
              current={current}
              ready={ready}
              onClose={() => setShowTools(false)}
              onApplied={(message) => {
                setInspected(undefined);
                setShowTools(false);
                setNotice(message);
              }}
              reload={reload}
            />
          )}
        </>
      )}
      {preview && (
        <DatabasePreview {...preview} onClose={() => setPreview(undefined)} />
      )}
      {comparison
        && selected
        && entries.length > 1
        && comparison.revision === revision
        && target.instanceId === comparison.scope.target.instanceId && (
          <CompareSchema
            entries={entries}
            selected={selected}
            scope={comparison.scope}
            close={() => setComparison(undefined)}
          />
        )}
    </section>
  );
};
