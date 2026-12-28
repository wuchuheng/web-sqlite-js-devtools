import type { Plugin } from "vite";

/** Attach the panel and its offscreen bridge only for vite build --mode development. */
export declare function webSqliteDevTools(options: {
  /** Path of the emitted offscreen HTML relative to the extension root. */
  offscreen: string;
}): Plugin;
