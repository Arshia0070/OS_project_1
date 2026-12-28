const sample = [
  [0, 8, 2, 200],
  [1, 4, 1, 350],
  [2, 2, 3, 150],
  [3, 6, 2, 400],
  [4, 3, 1, 100],
];
class Memory {
  constructor(size) {
    this.size = size;
    this.blocks = [];
  }
  holes() {
    let start = 0,
      free = [];
    for (const b of [...this.blocks, { start: this.size, size: 0 }]) {
      if (start < b.start) free.push({ start, size: b.start - start });
      start = b.start + b.size;
    }
    return free;
  }
  allocate(id, size, fit) {
    const holes = this.holes().filter((h) => h.size >= size);
    if (fit !== "First")
      holes.sort((a, b) =>
        fit === "Best" ? a.size - b.size : b.size - a.size,
      );
    if (!holes.length) return false;
    this.blocks.push({ start: holes[0].start, size, id });
    this.blocks.sort((a, b) => a.start - b.start);
    return true;
  }
  free(id) {
    this.blocks = this.blocks.filter((b) => b.id !== id);
  }
}
function choose(queue, policy) {
  const key =
    policy === "SJF" ? "left" : policy === "Priority" ? "priority" : null;
  let i = 0;
  if (key)
    queue.forEach((p, j) => {
      if (p[key] < queue[i][key]) i = j;
    });
  return queue.splice(i, 1)[0];
}
// Single-instance Banker's safety check. Both clients declare A and B.
function safe(owners, clients) {
  const work = { ...owners },
    pending = new Set(clients);
  while (pending.size) {
    const p = [...pending].find((id) =>
      Object.values(work).every((owner) => !owner || owner === id),
    );
    if (!p) return false;
    pending.delete(p);
    for (const k in work) if (work[k] === p) work[k] = 0;
  }
  return true;
}
class BufferLab {
  count = 2;
  races = 0;
  phase = 0;
  step(mutex) {
    // Each transaction produces one item and consumes one.
    switch (this.phase) {
      case 0:
        this.before = this.count;
        this.mode = mutex;
        this.producer = this.count;
        break;
      case 1:
        if (this.mode) this.count = this.producer + 1;
        else this.consumer = this.count;
        break;
      case 2:
        if (this.mode) this.consumer = this.count;
        else this.count = this.producer + 1;
        break;
      case 3:
        this.count = this.consumer - 1;
        if (this.count !== this.before) {
          this.races++;
          this.count = this.before;
          this.phase = 0;
          return true;
        }
    }
    this.phase = (this.phase + 1) % 4;
    return false;
  }
}
class Simulation {
  time = 0;
  busy = 0;
  switches = 0;
  faults = 0;
  misses = 0;
  deadlocks = 0;
  usage = 0;
  jobs = [];
  queue = [];
  owners = { A: 0, B: 0 };
  lab = new BufferLab();
  log = [];
  blocked = false;
  constructor({
    rows = sample,
    size = 800,
    cores = 1,
    policy = "RR",
    quantum = 2,
    fit = "First",
    banker = true,
    mutex = true,
  } = {}) {
    Object.assign(this, { policy, quantum, fit, banker, mutex });
    this.ram = new Memory(size);
    this.cpus = Array.from({ length: cores }, () => ({ history: [] }));
    rows.forEach((row) => this.add(...row));
  }
  add(arrival, burst, priority, mb) {
    this.jobs.push({
      id: this.jobs.length + 1,
      arrival,
      burst,
      left: burst,
      priority,
      mb,
      state: "New",
      wait: 0,
      pages: [],
      refs: 0,
    });
  }
  note(s) {
    this.log.unshift([this.time, s]);
    this.log.length = Math.min(60, this.log.length);
  }
  ready(p) {
    p.state = "Ready";
    p.reason = "";
    this.queue.push(p);
  }
  admit() {
    for (const p of this.jobs) {
      if (p.arrival > this.time) continue;
      if (p.state === "New" || p.reason === "RAM") {
        if (this.ram.allocate(p.id, p.mb, this.fit)) {
          this.ready(p);
          this.note("P" + p.id + " admitted");
        } else if (p.state === "New") {
          p.state = "Waiting";
          p.reason = "RAM";
          this.misses++;
          this.note("P" + p.id + " waiting for RAM");
        }
      } else if (p.state === "Waiting" && this.canGrant(p, p.reason))
        this.ready(p);
    }
  }
  canGrant(p, key) {
    return (
      !this.owners[key] &&
      (!this.banker || safe({ ...this.owners, [key]: p.id }, [1, 2]))
    );
  }
  release(p) {
    for (const k in this.owners)
      if (this.owners[k] === p.id) this.owners[k] = 0;
  }
  recover() {
    if (!this.blocked) return;
    const p = this.jobs[1];
    this.release(p);
    p.left = p.burst;
    p.pages = [];
    this.ready(p);
    this.blocked = false;
    this.banker = true;
    this.note("Rolled back P2 and enabled Banker");
  }
  get finished() {
    return this.jobs.every((p) => p.state === "Terminated");
  }
  tick() {
    if (this.finished || this.blocked) return;
    this.admit();
    for (const c of this.cpus) {
      while (c.p || this.queue.length) {
        const p = c.p ?? choose(this.queue, this.policy);
        const key = (p.id === 1 ? "AB" : p.id === 2 ? "BA" : "")[
          p.burst - p.left
        ];
        if (key && !this.canGrant(p, key)) {
          p.state = "Waiting";
          p.reason = key;
          c.p = null;
          this.note("P" + p.id + " waits for " + key);
          continue;
        }
        if (key) {
          this.owners[key] = p.id;
          this.note("P" + p.id + " locked " + key);
        }
        if (c.last && c.last !== p.id) this.switches++;
        c.last = p.id;
        c.p = p;
        p.state = "Running";
        p.first ??= this.time;
        this.busy++;
        p.left--;
        // Per-process FIFO, three resident virtual pages.
        const page = [0, 1, 0, 2, 3, 1, 0, 3][p.refs++ % 8];
        if (!p.pages.includes(page)) {
          this.faults++;
          if (p.pages.length === 3) p.pages.shift();
          p.pages.push(page);
        }
        break;
      }
      c.history.push(c.p?.id || 0);
    }
    for (const p of this.queue) p.wait++;
    this.usage +=
      this.ram.blocks.reduce((n, b) => n + b.size, 0) / this.ram.size;
    if (this.lab.step(this.mutex)) this.note("Lost update! Buffer restored");
    this.time++;
    for (const c of this.cpus) {
      const p = c.p;
      if (!p) continue;
      p.slice = (p.slice || 0) + 1;
      if (!p.left) {
        p.end = this.time;
        p.state = "Terminated";
        this.release(p);
        this.ram.free(p.id);
        c.p = null;
        this.note("P" + p.id + " finished");
      }
    }
    const [a, b] = this.jobs;
    if (
      a?.state === "Waiting" &&
      b?.state === "Waiting" &&
      this.owners[a.reason] === 2 &&
      this.owners[b.reason] === 1
    ) {
      this.blocked = true;
      this.deadlocks++;
      this.note("Circular wait detected");
    }
    this.admit();
    for (const c of this.cpus)
      if (c.p && this.policy === "RR" && c.p.slice >= this.quantum) {
        c.p.slice = 0;
        this.ready(c.p);
        c.p = null;
      }
  }
  metrics() {
    const done = this.jobs.filter((p) => p.end),
      started = this.jobs.filter((p) => p.first != null);
    const avg = (ps, fn) =>
      ps.reduce((a, p) => a + fn(p), 0) / (ps.length || 1);
    const cpu = this.busy / (this.time || 1) / this.cpus.length,
      ram = this.usage / (this.time || 1);
    const wait = avg(this.jobs, (p) => p.wait),
      starved = this.jobs.filter((p) => p.wait > 12).length;
    const score = Math.max(
      0,
      Math.round(
        (600 * done.length) / this.jobs.length +
          200 * cpu +
          100 * ram +
          (100 * done.length) / (this.time || 1) -
          5 * wait -
          20 * starved -
          100 * this.deadlocks -
          30 * this.lab.races -
          10 * this.misses -
          this.faults,
      ),
    );
    return {
      cpu,
      ram,
      wait,
      starved,
      done: done.length,
      score,
      response: avg(started, (p) => p.first - p.arrival),
      turnaround: avg(done, (p) => p.end - p.arrival),
      throughput: done.length / (this.time || 1),
    };
  }
}
if (typeof module !== "undefined")
  module.exports = { Simulation, Memory, BufferLab, safe, choose };
