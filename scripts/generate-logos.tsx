import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const directory = new URL("../public/img/", import.meta.url);
const svg = await readFile(new URL("logo.svg", directory), "utf8");

for (const size of [16, 32, 48, 128]) {
  // Sharp ignores the SVG's viewport queries. Apply its small-icon strokes before rasterizing.
  const source = svg.replace(
    /@media\s*\(max-width:\s*(\d+)px\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g,
    (_rule, limit: string, css: string) => (size <= Number(limit) ? css : ""),
  );
  const icon = sharp(Buffer.from(source)).resize(size, size);
  for (const inactive of [false, true]) {
    const name = `logo-${size}${inactive ? "-inactive" : ""}.png`;
    const png = inactive ? icon.clone().grayscale() : icon.clone();
    const info = await png
      .png()
      .toFile(fileURLToPath(new URL(name, directory)));
    assert.equal(info.width, size);
    assert.equal(info.height, size);
    assert.equal(info.channels, 4, `${name} must preserve transparency`);
    console.log(name);
  }
}
