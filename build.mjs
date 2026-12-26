import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
const base = process.argv[2];
if (base && !base.startsWith("https://"))
  throw Error("Supply HTTPS Pages base URL");
const url = base && new URL("sf-sweeping.geojson", base.replace(/\/?$/, "/"));
await mkdir("_site", { recursive: true });
for (const file of ["index.html", "setup.gif", "card.png"])
  await copyFile("docs/" + file, "_site/" + file);
await copyFile("sf-sweeping.geojson", "_site/sf-sweeping.geojson");
const code = (await readFile("parking.js", "utf8")).replace(
  '"DEPLOY_URL"',
  JSON.stringify(url?.href ?? "DEPLOY_URL"),
);
await writeFile("_site/parking.js", code);
await writeFile("_site/Street Sweep Guard.js", code);
