import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const S = functionsFrom(source("store"), {}, ["KEY", "MOD"]);
const { KEY } = S;

function setup(checkJobs) {
  let now = 0;
  const state = { [KEY.jobs]: { "run:test": { status: "running" } } };
  const jobs = functionsFrom(source("jobs"), {
    KEY, Date: { now: () => now },
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
  }, ["anyRunning", "holdLease"]);
  const copy = runnerId => Object.assign(view(source("main"), { S, ...jobs, checkJobs }), { runnerId, tracking: false });
  return { ...events(), a: copy("a"), b: copy("b"), state, holdLease: jobs.holdLease, advance(ms) { now += ms; } };
}

test("a slow check keeps the lease without starting another check in either copy", async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  let checks = 0;
  const h = setup(() => { checks++; return pending; });
  h.a.track(h.cx);
  for (let i = 0; i < 6; i++) {
    h.advance(1000);
    h.b.track(h.cx);
    h.a.track(h.cx);
  }
  assert.equal(h.holdLease(h.b.runnerId), false);
  assert.equal(h.state[KEY.lease].owner, h.a.runnerId);
  assert.ok(h.state[KEY.lease].at >= 4000);
  assert.equal(h.a.tracking, true);
  assert.equal(h.b.tracking, false);
  assert.equal(checks, 1);
  finish();
  await h.settle();
  assert.equal(h.a.tracking, false);
});

test("another copy takes over four seconds after the owner stops polling", async () => {
  let checks = 0;
  const h = setup(async () => { checks++; });
  h.a.track(h.cx);
  await h.settle();
  h.advance(3999);
  h.b.track(h.cx);
  assert.equal(checks, 1);
  h.advance(1);
  h.b.track(h.cx);
  await h.settle();
  assert.equal(h.state[KEY.lease].owner, h.b.runnerId);
  assert.equal(checks, 2);
});

test("finished jobs need neither a lease nor a check", async () => {
  let checks = 0;
  const h = setup(async () => { checks++; });
  h.state[KEY.jobs]["run:test"].status = "ok";
  h.a.track(h.cx);
  await h.settle();
  assert.equal(h.state[KEY.lease], undefined);
  assert.equal(checks, 0);
});

test("the owner retries on the next tick if spawn throws before the check starts", async () => {
  let checks = 0;
  const h = setup(async () => { checks++; });
  h.a.track({ spawn() { throw new RangeError("task limit reached"); } });
  assert.equal(h.a.tracking, false);
  assert.equal(checks, 0);

  h.advance(1000);
  h.a.track(h.cx);
  h.b.track(h.cx);
  assert.equal(h.a.tracking, true);
  assert.equal(h.b.tracking, false);
  await h.settle();
  assert.equal(checks, 1);
  assert.equal(h.a.tracking, false);
});

for (const [outcome, fail] of [
  ["throws", () => { throw new Error("failed"); }],
  ["rejects", async () => { throw new Error("failed"); }],
]) {
  test(`the next tick can check again after checkJobs ${outcome}`, async () => {
    let checks = 0;
    const h = setup(() => { if (++checks === 1) return fail(); });
    h.a.track(h.cx);
    await h.settle();
    assert.equal(h.a.tracking, false);
    h.advance(1000);
    h.a.track(h.cx);
    await h.settle();
    assert.equal(checks, 2);
  });
}
