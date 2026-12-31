import { useLayoutEffect, useRef, type ReactNode } from "react";

export function ActionMenu({
  x,
  y,
  label,
  close,
  children,
}: {
  x: number;
  y: number;
  label: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const position = () => {
      node.style.left =
        Math.max(0, Math.min(x, innerWidth - node.offsetWidth)) + "px";
      node.style.top =
        Math.max(0, Math.min(y, innerHeight - node.offsetHeight)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(node);
    return () => {
      observer.disconnect();
      node.close();
    };
  }, [x, y]);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className="db-prompt object-actions"
      onCancel={(e) => {
        if (e.target === e.currentTarget) {
          close();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          close();
        }
      }}
    >
      {children}
    </dialog>
  );
}
