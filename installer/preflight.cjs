const { randomUUID } = require("node:crypto");
const id = () => randomUUID().toUpperCase();
const action = (name, params) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions." + name,
  WFWorkflowActionParameters: params,
});
const output = (OutputUUID, OutputName) => ({
  WFSerializationType: "WFTextTokenAttachment",
  Value: { Type: "ActionOutput", OutputUUID, OutputName },
});
// Check the major version. Do not parse 26.10 as a decimal.
const supported =
  "^(?:26[.](?:[3-9]|[1-9][0-9]+)|2[7-9]|[3-9][0-9]|[1-9][0-9]{2,})(?:[.]|$)";
function preflight(actions) {
  const device = id(),
    match = id(),
    group = id();
  const branch = (mode, params = {}) =>
    action("conditional", {
      GroupingIdentifier: group,
      WFControlFlowMode: mode,
      ...params,
    });
  return [
    action("getdevicedetails", {
      WFDeviceDetail: "System Version",
      UUID: device,
    }),
    action("text.match", {
      WFInput: output(device, "System Version"),
      WFMatchTextPattern: supported,
      UUID: match,
    }),
    branch(0, {
      WFInput: { Type: "Variable", Variable: output(match, "Matches") },
      WFCondition: 100,
    }),
    ...actions,
    branch(1),
    action("alert", {
      WFAlertActionTitle: "Street Sweep Guard requires iOS 26.3 or later",
      WFAlertActionMessage:
        "Open Settings → General → Software Update. Install iOS 26.3 or later. After your iPhone restarts, run Street Sweep Guard again.",
      WFAlertActionCancelButtonShown: false,
    }),
    branch(2, { UUID: id() }),
  ];
}
function checkRelease(actions) {
  if (
    actions.some(
      (a) =>
        a.WFWorkflowActionIdentifier ===
        "dk.simonbs.Scriptable.RunScriptInlineIntent",
    )
  )
    throw Error(
      "Release blocked. Replace both obsolete Scriptable actions with current Run Script actions. Use --draft for local tests only.",
    );
}
module.exports = { preflight, checkRelease };
