const test = require("node:test");
const assert = require("node:assert/strict");
const { Simulation, Memory, BufferLab } = require("./engine");
test("Classic workload and response timing", () => {
  const s = new Simulation();
  for (let i = 0; i < 23; i++) s.tick();
  assert.equal(s.metrics().score, 849);
  assert.equal(s.metrics().wait, 2);
  assert.equal(s.metrics().response, 5.6);
  assert.equal(s.metrics().turnaround, 11.6);
  assert.deepEqual(s.cpus[0].history.slice(0, 7), [1, 1, 3, 3, 1, 1, 5]);
});
test("unprotected interleaving loses an update", () => {
  for (const mutex of [true, false]) {
    const b = new BufferLab();
    for (let i = 0; i < 4; i++) b.step(mutex);
    assert.equal(b.races, mutex ? 0 : 1);
  }
});
test("circular wait and rollback", () => {
  const s = new Simulation({ banker: false, quantum: 1 });
  for (let i = 0; i < 4; i++) s.tick();
  assert.ok(s.blocked);
  s.recover();
  for (let i = 0; i < 20; i++) s.tick();
  assert.ok(s.finished);
  assert.equal(s.deadlocks, 1);
});
test("placement and coalescing", () => {
  for (const [fit, address] of Object.entries({
    First: 0,
    Best: 40,
    Worst: 70,
  })) {
    const m = new Memory(120);
    [30, 10, 20, 10].forEach((size, i) => m.allocate(i, size, "First"));
    m.free(0);
    m.free(2);
    assert.equal(m.allocate(7, 51, fit), false);
    m.allocate(8, 15, fit);
    assert.equal(m.blocks.find((b) => b.id === 8).start, address);
    for (const i of [1, 3, 8]) m.free(i);
    assert.deepEqual(m.holes(), [{ start: 0, size: 120 }]);
  }
});
test("FIFO eviction after a hit", () => {
  const s = new Simulation({ policy: "FCFS" });
  for (let i = 0; i < 5; i++) s.tick();
  assert.deepEqual(s.jobs[0].pages, [1, 2, 3]);
  assert.equal(s.faults, 4);
});
for (const policy of ["RR", "SJF", "FCFS", "Priority"])
  for (const fit of ["First", "Best", "Worst"])
    for (const cores of [1, 2, 4])
      test([policy, fit, cores].join(" "), () => {
        const s = new Simulation({ cores, policy, fit, quantum: 1 });
        for (let i = 0; i < 20; i++)
          s.add(i, 1 + (i % 8), 1 + (i % 4), 50 + 50 * (i % 9));
        while (!s.finished && s.time < 200) {
          s.tick();
          assert.ok(!s.blocked);
          const blocks = s.ram.blocks;
          blocks.forEach((b, i) => {
            assert.ok(b.start + b.size <= (blocks[i + 1]?.start ?? 800));
          });
        }
        assert.ok(s.finished);
        assert.equal(
          s.busy,
          s.jobs.reduce((n, p) => n + p.burst, 0),
        );
        assert.deepEqual(s.owners, { A: 0, B: 0 });
        assert.equal(s.ram.blocks.length, 0);
      });
