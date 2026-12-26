// Validate the version routing inside a built Shortcut, including the path
// that must not invoke Scriptable. This doesn't emulate Apple's action engine.
const assert = require("node:assert/strict");

module.exports = function verifyVersions(actions) {
  const ids = actions.map((a) => a.WFWorkflowActionIdentifier);
  assert.deepEqual(ids.slice(0, 3), [
    "is.workflow.actions.getdevicedetails",
    "is.workflow.actions.text.match",
    "is.workflow.actions.conditional",
  ]);
  assert.equal(ids.at(-2), "is.workflow.actions.alert");
  const params = actions.map((a) => a.WFWorkflowActionParameters);
  const regex = new RegExp(params[1].WFMatchTextPattern);
  assert.equal(params[0].WFDeviceDetail, "System Version");
  assert.equal(params[1].WFInput.Value.OutputUUID, params[0].UUID);
  assert.equal(params[2].WFInput.Variable.Value.OutputUUID, params[1].UUID);
  assert.equal(params[2].WFCondition, 100);
  assert.deepEqual(
    [2, actions.length - 3, actions.length - 1].map(
      (i) => params[i].WFControlFlowMode,
    ),
    [0, 1, 2],
  );
  assert.ok(
    [actions.length - 3, actions.length - 1].every(
      (i) => params[i].GroupingIdentifier === params[2].GroupingIdentifier,
    ),
  );
  for (const version of ["26.2.1", "26.3", "26.10.1", "27.0", "27.3"]) {
    const supported = version !== "26.2.1";
    assert.equal(regex.test(version), supported, version);
    const branch = supported ? ids.slice(3, -3) : ids.slice(-2, -1);
    assert.equal(
      branch.filter((id) => id.startsWith("dk.simonbs.Scriptable.")).length,
      supported ? 2 : 0,
    );
  }
};
