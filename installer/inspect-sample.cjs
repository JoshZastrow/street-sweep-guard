// Inspect a public, disposable sample containing only the new Run Script action.
// Do not log the temporary download URL. Never execute the downloaded actions.
const cp = require("node:child_process");
const url = new URL(process.argv[2]);
if (
  url.origin !== "https://www.icloud.com" ||
  !/^\/shortcuts\/[a-f0-9]{32}$/.test(url.pathname)
)
  throw Error("Expected an Apple Shortcut link");
function download(address) {
  return cp.execFileSync(
    "curl",
    ["--retry", "3", "--max-time", "35", "--proto", "=https", "-fsSL", address],
    { maxBuffer: 4000000 },
  );
}
const meta = JSON.parse(
  download(
    url.origin + url.pathname.replace("/shortcuts/", "/shortcuts/api/records/"),
  ),
).fields;
const workflow = JSON.parse(
  cp.execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], {
    input: download(meta.shortcut.value.downloadURL),
  }),
);
if (!workflow.WFWorkflowActions.length || workflow.WFWorkflowActions.length > 3)
  throw Error("Expected a small sample");
console.log(JSON.stringify(workflow.WFWorkflowActions, null, 2));
