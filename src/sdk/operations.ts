import {
  inspectDatabase,
  listOpfsInPage,
  saveFileInPage,
  readFileInPage,
  deleteDirectoryInPage,
  deleteFileInPage,
} from "../devtools/services/databaseService";
import { capture } from "../devtools/services/fileSnapshot";
import { mutate } from "../devtools/services/tableMutation";
import { inPage } from "../devtools/services/querySession";

export const portName = "web-sqlite-devtools:offscreen";

// Send a name only. Both bundles use the same implementations as the web panel.
export const operations = {
  inspectDatabase,
  listOpfsInPage,
  saveFileInPage,
  readFileInPage,
  deleteDirectoryInPage,
  deleteFileInPage,
  capture,
  mutate,
  inPage,
};
