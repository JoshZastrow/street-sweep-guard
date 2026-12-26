// Node.js 20+. Run manually, once per desired data snapshot.
// node pull-data.mjs [output-path] [--force]
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  access,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SOURCE = "https://data.sf.gov/resource/yhqp-riqs.geojson";

function validateSnapshot(data) {
  if (
    data?.type !== "FeatureCollection" ||
    !Array.isArray(data.features) ||
    data.features.length === 0
  ) {
    throw new Error("Empty or invalid DataSF feature collection");
  }
  let mapped = 0;
  const ids = new Set();
  for (const feature of data.features) {
    const p = feature?.properties;
    if (
      feature?.type !== "Feature" ||
      !p ||
      p.blocksweepid == null ||
      p.cnn == null ||
      p.weekday == null ||
      p.fromhour == null ||
      p.tohour == null ||
      p.cnnrightleft == null ||
      ![1, 2, 3, 4, 5].every((n) => p["week" + n] != null) ||
      p.holidays == null
    ) {
      throw new Error("Missing expected street-sweeping rule fields");
    }
    if (
      !p.corridor ||
      !["Mon", "Tues", "Wed", "Thu", "Fri", "Sat", "Sun", "Holiday"].includes(
        p.weekday,
      ) ||
      !["L", "R"].includes(p.cnnrightleft) ||
      ![p.fromhour, p.tohour].every((h) =>
        /^(?:[0-9]|1[0-9]|2[0-3])$/.test(h),
      ) ||
      +p.fromhour === +p.tohour ||
      !["holidays", "week1", "week2", "week3", "week4", "week5"].every((k) =>
        /^[01]$/.test(p[k]),
      )
    )
      throw Error("Unexpected sweep fields");
    const id = String(p.blocksweepid);
    if (ids.has(id)) throw new Error("Duplicate block-sweep ID: " + id);
    ids.add(id);
    if (
      feature.geometry &&
      !["LineString", "MultiLineString"].includes(feature.geometry.type)
    ) {
      throw new Error("Unexpected geometry type: " + feature.geometry.type);
    }
    if (feature.geometry?.coordinates?.length) mapped++;
  }
  if (!mapped) throw new Error("Dataset contains no mapped blockfaces");
  return mapped;
}

export async function pullDataOnce({
  output = "sf-sweeping.geojson",
  force = false,
  fetchImpl = globalThis.fetch,
  pageSize = 5000,
} = {}) {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 5000) {
    throw new Error("pageSize must be an integer from 1 to 5000");
  }
  output = resolve(output);
  if (!force) {
    let exists = true;
    try {
      await access(output);
    } catch (e) {
      if (e.code === "ENOENT") exists = false;
      else throw e;
    }
    if (exists) {
      const snapshot = JSON.parse(await readFile(output, "utf8"));
      const mapped = validateSnapshot(snapshot);
      if (snapshot.rows != null && snapshot.rows !== snapshot.features.length)
        throw Error("Incomplete snapshot");
      return {
        path: output,
        cached: true,
        rows: snapshot.features.length,
        mapped,
      };
    }
  }

  const features = [];
  const seen = new Set();
  for (let offset = 0; ;) {
    const url = new URL(SOURCE);
    url.searchParams.set("$limit", String(pageSize));
    url.searchParams.set("$offset", String(offset));
    url.searchParams.set("$order", "blocksweepid");
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw new Error("DataSF request failed: HTTP " + response.status);
    const page = await response.json();
    if (page?.type !== "FeatureCollection" || !Array.isArray(page.features)) {
      throw new Error("Invalid GeoJSON page at offset " + offset);
    }
    if (page.features.length === 0) break;
    for (const feature of page.features) {
      const id = feature?.properties?.blocksweepid;
      if (id == null || seen.has(String(id))) {
        throw new Error(
          "Missing or duplicate block-sweep ID at offset " + offset,
        );
      }
      seen.add(String(id));
      features.push(feature);
    }
    offset += page.features.length;
    // Fetch until an empty page, even if the service caps page size.
  }

  const snapshot = {
    type: "FeatureCollection",
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    rows: features.length,
    features,
  };
  const mapped = validateSnapshot(snapshot);
  if (snapshot.rows != null && snapshot.rows !== snapshot.features.length)
    throw Error("Incomplete snapshot");
  await mkdir(dirname(output), { recursive: true });
  const temp = output + ".tmp-" + process.pid;
  try {
    await writeFile(temp, JSON.stringify(snapshot));
    await rename(temp, output);
  } finally {
    await rm(temp, { force: true });
  }
  return { path: output, cached: false, rows: features.length, mapped };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const output = args.find((a) => a !== "--force") || "sf-sweeping.geojson";
  pullDataOnce({ output, force })
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
