const test = require("node:test"),
  assert = require("node:assert/strict");
const { preflight, checkRelease } = require("./preflight.cjs");
test("the native check routes older devices to instructions before Scriptable", () => {
  const actions = preflight([{ WFWorkflowActionIdentifier: "mock" }]);
  const pattern = new RegExp(
    actions[1].WFWorkflowActionParameters.WFMatchTextPattern,
  );
  for (const version of [
    "",
    "unknown",
    "16.7",
    "26",
    "26.0",
    "26.1",
    "26.2.9",
    "26.30x",
  ])
    assert.equal(pattern.test(version), false);
  for (const version of [
    "26.3",
    "26.3.1",
    "26.9",
    "26.10.1",
    "27",
    "27.0",
    "27.0.1",
    "28.3",
    "30.0",
    "100.2",
  ])
    assert.ok(pattern.test(version));
  assert.equal(actions[3].WFWorkflowActionIdentifier, "mock");
  assert.equal(actions[4].WFWorkflowActionParameters.WFControlFlowMode, 1);
  assert.match(
    actions[5].WFWorkflowActionParameters.WFAlertActionMessage,
    /run Street Sweep Guard again/,
  );
});
test("release stops if either action is obsolete", () => {
  const bad = {
    WFWorkflowActionIdentifier: "dk.simonbs.Scriptable.RunScriptInlineIntent",
  };
  for (const actions of [
    [bad, {}],
    [{}, bad],
  ])
    assert.throws(() => checkRelease(preflight(actions)), /Release blocked/);
});
