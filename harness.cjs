const fs = require("node:fs");
process.env.TZ = "America/Los_Angeles";
const code = fs.readFileSync(__dirname + "/parking.js", "utf8");
const api = Function(
  code.slice(0, code.lastIndexOf("await run()")) +
    "return {onPark,validate,matchCurb,nextSweep,phone,marker}",
)();
const data = () =>
  JSON.parse(fs.readFileSync(__dirname + "/sf-sweeping.geojson"));
function mock() {
  const snapshot = data();
  let state,
    items = [];
  const io = {
    data: () => snapshot,
    state: () => state,
    commit: (s) => (state = s),
    now: () => new Date("2026-12-21T12:00:00-08:00"),
    locate: () => ({
      latitude: io.lat,
      longitude: -122.423746,
      accuracyMeters: io.accuracy,
    }),
    list: () => items,
    save(r, title, dueDate) {
      if (!r) {
        r = {
          identifier: "demo",
          remove() {
            items = items.filter((x) => x !== r);
          },
        };
        items.push(r);
      }
      Object.assign(r, { title, dueDate, dueDateIncludesTime: true });
      return r.identifier;
    },
  };
  return async (lat = 37.77685, accuracy = 2) => {
    io.lat = lat;
    io.accuracy = accuracy;
    const result = await api.onPark(io);
    return { ...result, active: items.length, retained: state?.curbId };
  };
}
module.exports = { ...api, data, mock };
if (require.main === module)
  (async () => {
    const disconnect = mock();
    for (const args of [[], [], [37.77678, 15], [37.77672]])
      console.log(await disconnect(...args));
  })();
