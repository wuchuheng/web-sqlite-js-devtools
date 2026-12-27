import { SQLite } from "@codemirror/lang-sql";
import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { memo, type ReactNode } from "react";

export const sqlHighlighter = tagHighlighter([
  { tag: [tags.keyword, tags.null, tags.bool], class: "sql-keyword" },
  { tag: tags.typeName, class: "sql-type" },
  { tag: tags.string, class: "sql-string" },
  { tag: tags.number, class: "sql-number" },
  { tag: tags.comment, class: "sql-comment" },
]);

export const SqlText = memo(function SqlText({
  sql,
  inline,
}: {
  sql: string;
  inline?: boolean;
}) {
  // Bound parsing and DOM nodes per event. Keep the entire tail as plain text.
  const prefix = sql
    .slice(0, inline ? 512 : 8192)
    .replace(/[\ud800-\udbff]$/, "");
  const parts: ReactNode[] = [];
  let end = 0;
  highlightTree(
    SQLite.language.parser.parse(prefix),
    sqlHighlighter,
    (from, to, style) => {
      if (from > end) {
        parts.push(sql.slice(end, from));
      }
      parts.push(
        <span key={from} className={style}>
          {sql.slice(from, to)}
        </span>,
      );
      end = to;
    },
  );
  parts.push(sql.slice(end));
  return <>{parts}</>;
});
