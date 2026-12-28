import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix, sep } from "node:path";
import { fileURLToPath } from "node:url";

const folder = "web-sqlite-devtools";
const dist = fileURLToPath(new URL("./dist", import.meta.url));

function asset(bundle, name) {
  const file = bundle[name];
  if (file?.type !== "asset") {
    throw new Error(`[${folder}] Missing build output: ${name}`);
  }
  return typeof file.source === "string"
    ? file.source
    : new TextDecoder().decode(file.source);
}

function inject(html, script) {
  return /<\/body\s*>/i.test(html)
    ? html.replace(/<\/body\s*>/i, script + "\n$&")
    : html + "\n" + script;
}

export function webSqliteDevTools({ offscreen }) {
  return {
    name: folder,
    apply: (_, { command, mode }) =>
      command === "build" && mode === "development",
    generateBundle: {
      // CRXJS emits manifest.json in its normal generateBundle hook.
      order: "post",
      handler({ dir }, bundle) {
        if (
          typeof offscreen !== "string"
          || !/^[\w@./-]+\.html?$/i.test(offscreen)
          || offscreen.startsWith("/")
          || offscreen.startsWith("../")
          || posix.normalize(offscreen) !== offscreen
        ) {
          throw new Error(
            `[${folder}] Expected a relative offscreen HTML output path`,
          );
        }
        if (
          Object.keys(bundle).some((name) => name.split("/")[0] === folder)
          || (dir && existsSync(join(dir, folder)))
        ) {
          throw new Error(
            `[${folder}] Output directory already in use: ${folder}`,
          );
        }

        const manifest = JSON.parse(asset(bundle, "manifest.json"));
        const html = asset(bundle, offscreen);
        // CRXJS strips a page URL's query and fragment when emitting its HTML.
        const page = manifest.devtools_page
          ?.split(/[?#]/)[0]
          .replace(/^\.?\//, "");
        if (page === offscreen) {
          throw new Error(
            `[${folder}] The offscreen and DevTools pages must be distinct`,
          );
        }
        const register = `<script src="/${folder}/devtools.js" data-offscreen="${offscreen}"></script>`;
        const bridge = `<script type="module" src="/${folder}/offscreen.js"></script>`;
        const files = readdirSync(dist, { recursive: true }).filter((name) =>
          statSync(join(dist, name)).isFile(),
        );
        for (const entry of ["offscreen.js", "devtools.js", "panel.html"]) {
          if (!files.includes(entry)) {
            throw new Error(`[${folder}] Missing SDK file: ${entry}`);
          }
        }
        if (files.includes("devtools.html")) {
          throw new Error(
            `[${folder}] SDK conflict: devtools.html is generated`,
          );
        }

        const emit = (fileName, source) =>
          this.emitFile({
            type: "asset",
            fileName: folder + "/" + fileName,
            source,
          });
        if (page) {
          bundle[page].source = inject(asset(bundle, page), register);
        } else {
          manifest.devtools_page = folder + "/devtools.html";
          bundle["manifest.json"].source =
            JSON.stringify(manifest, null, 2) + "\n";
          emit(
            "devtools.html",
            '<!doctype html>\n<meta charset="utf-8">\n' + register,
          );
        }
        bundle[offscreen].source = inject(html, bridge);
        for (const file of files) {
          emit(file.split(sep).join("/"), readFileSync(join(dist, file)));
        }
      },
    },
  };
}
