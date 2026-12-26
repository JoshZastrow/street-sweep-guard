const fs = require("node:fs"),
  z = require("node:zlib"),
  cp = require("node:child_process"),
  crypto = require("node:crypto");
const data = fs.readFileSync("sf-sweeping.geojson");
const compressed = z.deflateRawSync(data, { level: 9 });
const handler = fs.readFileSync("parking.js", "utf8");
const lib = require("esbuild").buildSync({
  stdin: {
    contents: 'export {inflateSync,strFromU8} from "fflate"',
    resolveDir: __dirname,
  },
  nodePaths: require.resolve.paths("fflate"),
  bundle: true,
  write: false,
  format: "iife",
  globalName: "codec",
  minify: true,
}).outputFiles[0].text;
const license = fs.readFileSync(
  require.resolve("fflate").replace(/lib\/node.cjs$/, "LICENSE"),
  "utf8",
);
const installer = `// Street Sweep Guard · one-time installer for Scriptable
// Snapshot: DataSF yhqp-riqs. No remote code or network requests.
/* ${license} */
${lib}
const scriptText=${JSON.stringify(handler)}
async function install(){
 const fm=FileManager.local()
 const filename='Street Sweep Guard.js'
 let scripts=fm
 try{const cloud=FileManager.iCloud(); if(cloud.documentsDirectory())scripts=cloud}catch{}
 const file=scripts.joinPath(scripts.documentsDirectory(),filename)
 if(scripts.fileExists(file)){
   if(scripts.isFileStoredIniCloud(file))await scripts.downloadFileFromiCloud(file)
   if(scripts.readString(file)!==scriptText)throw Error("A different Street Sweep Guard script exists. Rename it before installing. No script was replaced.")
 }
 const cache=fm.joinPath(fm.documentsDirectory(),"sf-sweeping.geojson")
 if(!fm.fileExists(cache)){
   const raw=codec.inflateSync(decode(payload()))
   if(raw.length!==${data.length})throw Error("Incomplete snapshot")
   fm.writeString(cache,codec.strFromU8(raw))
 }
 if(!scripts.fileExists(file))scripts.writeString(file,scriptText)
 if(scripts.readString(file)!==scriptText)throw Error("Could not verify saved script")
 return "Installed"
}
function decode(s){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
 const bytes=new Uint8Array(${compressed.length})
 let bits=0,value=0,n=0
 for(let i=0;i<s.length && s[i]!=='=';i++){
 value=(value<<6)|alphabet.indexOf(s[i]);bits+=6
 if(bits>=8){bits-=8;bytes[n++]=value>>>bits}
 }
 return bytes
}
function payload(){return "${compressed.toString("base64")}"}
`;
const core = handler.slice(0, handler.lastIndexOf("await run()"));
const source =
  installer +
  `
${core}
let result
try{await install();const io=phone();result=(await io.setup()).status+"\\n"+(parseInt(Device.systemVersion(),10)>=27?"In Shortcuts, turn on the CarPlay disconnect trigger.":"In Shortcuts, open Automation. Add CarPlay → Disconnects → Run Immediately. Choose Street Sweep Guard.");io.fm.writeString(io.path("guard-ready-v2"),"ready")}catch(e){result="Installation stopped. "+String(e)}
const a=new Alert();a.title="Street Sweep Guard";a.message=result;a.addAction("Done");await a.presentAlert()
Script.setShortcutOutput(result)
Script.complete()`;
const parking =
  core +
  `
const guardIO=phone()
if(guardIO.fm.fileExists(guardIO.path("guard-ready-v2"))){
 await run(true)
}else{Script.setShortcutOutput("INSTALL_GUARD")}
Script.complete()`;
const uuid = () => crypto.randomUUID().toUpperCase();
const group = uuid(),
  check = uuid();
const inline = (script, runInApp, UUID = uuid()) => ({
  WFWorkflowActionIdentifier: "dk.simonbs.Scriptable.UnifiedRunScriptIntent",
  WFWorkflowActionParameters: { javaScript:script, source:"javaScript", OpenWhenRun:runInApp, ShowWhenRun:false, UUID, AppIntentDescriptor:{TeamIdentifier:"8NQFWJHC63",BundleIdentifier:"dk.simonbs.Scriptable",Name:"Scriptable",AppIntentIdentifier:"UnifiedRunScriptIntent"} },
});
const branch = (mode, extra = {}) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
  WFWorkflowActionParameters: {
    GroupingIdentifier: group,
    WFControlFlowMode: mode,
    ...extra,
  },
});
const shortcut = {
  WFWorkflowName: "Street Sweep Guard",
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowIcon: {
    WFWorkflowIconStartColor: 463140863,
    WFWorkflowIconGlyphNumber: 61440,
  },
  WFWorkflowTypes: [],
  WFWorkflowTriggers: [
    {
      WFTriggerIdentifier: "WFCarPlayConnectionTrigger",
      WFTriggerSerializedParameters: { WFCarPlayConnectionType: "disconnect" },
      WFTriggerUUID: uuid(),
    },
  ],
  WFWorkflowActions: [
    inline(parking, false, check),
    branch(0, {
      WFInput: {
        Type: "Variable",
        Variable: {
          Value: {
            Type: "ActionOutput",
            OutputUUID: check,
            OutputName: "Result",
          },
          WFSerializationType: "WFTextTokenAttachment",
        },
      },
      WFCondition: 100,
    }),
    inline(source, true),
    branch(2, { UUID: uuid() }),
  ],
};
const { preflight, checkRelease } = require("./preflight.cjs");
shortcut.WFWorkflowActions = preflight(shortcut.WFWorkflowActions);
if (!process.argv.includes("--draft")) checkRelease(shortcut.WFWorkflowActions);
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
cp.execFileSync(
  "plutil",
  ["-convert", "binary1", "-o", out + "/unsigned.shortcut", "-"],
  { input: JSON.stringify(shortcut) },
);
const files = new Map(),
  local = {
    documentsDirectory: () => "/local",
    joinPath: (a, b) => a + "/" + b,
    fileExists: (k) => files.has(k),
    readString: (k) => files.get(k),
    writeString: (k, v) => files.set(k, v),
    isFileStoredIniCloud: () => false,
  };
const assert = require("node:assert/strict");
const run = new (async () => {}).constructor(
  "FileManager",
  "Alert",
  "Script",
  installer +
    "\ntry{await install()}catch(e){if(!String(e).includes('different Street'))throw e}",
);
(async () => {
  for (const cloud of [false, true]) {
    files.clear();
    const exec = () =>
      run(
        {
          local: () => local,
          iCloud() {
            if (!cloud) throw Error();
            return { ...local, documentsDirectory: () => "/cloud" };
          },
        },
        class {
          addAction() {}
          presentAlert() {}
        },
        { setShortcutOutput() {}, complete() {} },
      );
    await exec();
    await exec();
    const script = (cloud ? "/cloud" : "/local") + "/Street Sweep Guard.js";
    assert.equal(files.get(script), handler);
    assert.ok(
      data.equals(Buffer.from(files.get("/local/sf-sweeping.geojson"))),
    );
    files.set(script, "custom");
    await exec();
    assert.equal(files.get(script), "custom");
    console.log("Verified", script, "and full snapshot");
  }
})();
