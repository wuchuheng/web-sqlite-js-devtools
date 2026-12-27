import { isolateHistory } from "@codemirror/commands";
import type { EditorState, TransactionSpec } from "@codemirror/state";
import { formatDialect, sqlite } from "sql-formatter";

export function formatSql(state: EditorState): TransactionSpec | undefined {
  const selection = state.selection.main;
  const from = selection.empty ? 0 : selection.from;
  const to = selection.empty ? state.doc.length : selection.to;
  const source = state.sliceDoc(from, to);
  if (!source.trim()) {
    return undefined;
  }

  const formatted = formatDialect(source, { dialect: sqlite, tabWidth: 2 });
  // Preserve separators when a selection starts or ends between SQL tokens.
  const insert = selection.empty
    ? formatted
    : source.replace(source.trim(), () => formatted);
  if (!formatted || source === insert) {
    return undefined;
  }

  return {
    changes: { from, to, insert },
    selection: {
      anchor: from,
      head: selection.empty ? from : from + insert.length,
    },
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
  };
}
