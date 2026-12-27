import { useLayoutEffect, useEffect, useRef, useImperativeHandle } from "react";
import {
  autocompletion,
  closeBrackets,
  closeCompletion,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import {
  bracketMatching,
  HighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { sql, SQLite } from "@codemirror/lang-sql";
import { Compartment, Prec } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { formatSql } from "./formatSql";
import { getCompletions } from "../../services/databaseService";
import type { DatabaseTarget } from "../../../shared/messages";

const language = new Compartment();
const highlights = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.keyword, color: "var(--brand)", fontWeight: "bold" },
    { tag: tags.string, color: "var(--sql-string)" },
    { tag: tags.number, color: "var(--sql-number)" },
    { tag: tags.comment, color: "var(--muted)", fontStyle: "italic" },
  ]),
);

type EditorProps = {
  formatRef: React.MutableRefObject<(() => void) | null>;
  target?: DatabaseTarget;
  revision: number;
  running: boolean;
  value: string;
  selection?: { from: number; to: number };
  onEdit: (sql: string, selected: string) => void;
  onExecute: (sql: string) => void;
};

export function SqlEditor(props: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>();
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.value,
      extensions: [
        Prec.highest(
          EditorView.domEventHandlers({
            keydown(event, view) {
              if (
                event.key !== "Enter"
                || !(event.ctrlKey || event.metaKey)
                || event.isComposing
              ) {
                return false;
              }
              if (!event.repeat) {
                const { from, to } = view.state.selection.main;
                latest.current.onExecute(
                  view.state.sliceDoc(from, to) || view.state.doc.toString(),
                );
              }
              return true;
            },
          }),
        ),
        lineNumbers(),
        history(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ defaultKeymap: false }),
        keymap.of([
          ...completionKeymap,
          ...closeBracketsKeymap,
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        language.of(sql({ dialect: SQLite, upperCaseKeywords: true })),
        highlights,
        EditorView.contentAttributes.of({
          "aria-label": "SQL editor",
          spellcheck: "false",
        }),
        EditorView.lineWrapping,
        EditorView.updateListener.of(({ docChanged, selectionSet, state }) => {
          if (docChanged || selectionSet) {
            const { from, to } = state.selection.main;
            latest.current.onEdit(
              state.doc.toString(),
              state.sliceDoc(from, to),
            );
          }
        }),
      ],
    });
    editor.current = view;
    view.focus();
    return () => {
      view.destroy();
      editor.current = undefined;
    };
  }, []);

  useImperativeHandle(
    props.formatRef,
    () => () => {
      const view = editor.current!;
      const transaction = formatSql(view.state);
      if (transaction) {
        view.dispatch(transaction);
      }
      view.focus();
    },
    [],
  );

  const { value, selection, target, revision, running } = props;
  useLayoutEffect(() => {
    if (running && editor.current) {
      closeCompletion(editor.current);
    }
  }, [running]);
  useLayoutEffect(() => {
    const view = editor.current!;
    const changed = view.state.doc.toString() !== value;
    if (changed || selection) {
      view.dispatch({
        changes: changed
          ? { from: 0, to: view.state.doc.length, insert: value }
          : undefined,
        selection: {
          anchor: selection?.from ?? value.length,
          head: selection?.to ?? value.length,
        },
        scrollIntoView: true,
      });
      view.focus();
    }
  }, [value, selection]);

  const id = target?.instanceId;
  useEffect(() => {
    let active = true;
    const current = latest.current.target;
    if (current) {
      void getCompletions(current)
        .then((response) => {
          if (active && response.success && response.data && !response.stale) {
            editor.current?.dispatch({
              effects: language.reconfigure(
                sql({
                  dialect: SQLite,
                  schema: response.data,
                  upperCaseKeywords: true,
                }),
              ),
            });
          }
        })
        .catch(() => {
          // Schema access can fail while editing. SQLite keyword completion stays available.
        });
    }
    return () => {
      active = false;
    };
  }, [id, revision]);
  return <div className="sql-editor" ref={host} />;
}
