import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { DatabaseTarget } from "@/shared/messages";
import { databaseId } from "../../utils/databaseNames";

const empty: DatabaseTarget[] = [];

function Row({
  id,
  leaving,
  remove,
  children,
}: {
  id: string;
  leaving: boolean;
  remove: (id: string) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current!;
    row.inert = leaving;
    if (!leaving) {
      return undefined;
    }
    // Reduced motion and hidden panels can skip the CSS animation entirely.
    const transitions = row.getAnimations();
    if (!transitions.length) {
      remove(id);
      return undefined;
    }
    let current = true;
    void Promise.allSettled(
      transitions.map((transition) => transition.finished),
    ).then(() => {
      if (current) {
        remove(id);
      }
    });
    return () => {
      current = false;
    };
  }, [id, leaving, remove]);

  return (
    <div ref={ref} className="db-row-motion" aria-hidden={leaving || undefined}>
      <div>{children}</div>
    </div>
  );
}

export function DatabaseRows({
  databases = empty,
  children,
}: {
  databases?: DatabaseTarget[];
  children: (db: DatabaseTarget, index: number, leaving: boolean) => ReactNode;
}) {
  const [rows, setRows] = useState(databases);
  const live = useMemo(
    () => new Map(databases.map((db, index) => [databaseId(db), index])),
    [databases],
  );
  useLayoutEffect(() => {
    setRows((previous) => {
      if (previous === databases) {
        return previous;
      }
      const next = [...databases];
      previous.forEach((db, index) => {
        if (!live.has(databaseId(db))) {
          next.splice(index, 0, db);
        }
      });
      return next;
    });
  }, [databases, live]);
  const remove = useCallback((id: string) => {
    setRows((items) => items.filter((item) => databaseId(item) !== id));
  }, []);

  return rows.map((db) => {
    const id = databaseId(db);
    const index = live.get(id) ?? -1;
    return (
      <Row key={id} id={id} leaving={index < 0} remove={remove}>
        {children(databases[index] ?? db, index, index < 0)}
      </Row>
    );
  });
}
