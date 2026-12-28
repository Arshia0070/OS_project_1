const $ = (id) => document.getElementById(id);
function skyline() {
  const g = document.querySelector("canvas").getContext("2d");
  let seed = 5;
  const rand = (n) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
  function rect(color, x, y, w, h) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  const sky = g.createLinearGradient(0, 0, 0, 48);
  sky.addColorStop(0, "#493293");
  sky.addColorStop(1, "#ff93ad");
  rect(sky, 0, 0, 360, 48);
  for (let i = 0; i < 100; i++) rect("#fff9", rand(360), rand(28), 1, 1);
  for (let i = -14; i <= 14; i++) {
    const w = Math.round(Math.sqrt(196 - i * i));
    if (i < 4 || i % 3)
      rect(i < 0 ? "#ffe89a" : "#ffb37c", 243 - w, 22 + i, w * 2, 1);
  }
  for (const color of ["#704799", "#432e72", "#261f4b"]) {
    for (let x = 0; x < 360;) {
      const w = 4 + rand(12),
        y = 45 - rand(color === "#704799" ? 24 : 16);
      rect(color, x, y, w, 30);
      rect(color, x + 2, y - rand(6), 1, 7);
      for (let j = x + 1; j < x + w - 1; j += 3)
        for (let k = y + 2; k < 48; k += 3)
          if (rand(4) === 0) rect(rand(2) ? "#ffcd80" : "#ba9eff", j, k, 1, 1);
      x += w + rand(3);
    }
  }
  const shade = g.createLinearGradient(0, 0, 210, 0);
  shade.addColorStop(0, "#241958");
  shade.addColorStop(0.6, "#352266ee");
  shade.addColorStop(1, "#35226600");
  rect(shade, 0, 0, 210, 48);
}
skyline();
let sim,
  timer,
  ranking = [];
try {
  ranking = JSON.parse(localStorage.getItem("mania-v1") || "[]");
} catch {}
const setup = ["mission", "policy", "quantum", "fit", "cores"];
const color = (id) =>
  ["#89dbfc", "#ffac90", "#b2e68e", "#cbafff", "#ffda74", "#f9aaca"][
    (id - 1) % 6
  ];
const pill = (id) =>
  '<b class="pid" style="background:' + color(id) + '">P' + id + "</b>";
function render() {
  const s = sim,
    m = s.metrics();
  $("score").textContent = String(m.score).padStart(4, "0");
  $("time").textContent = "TICK " + s.time;
  $("status").textContent = s.blocked
    ? "⚠ DEADLOCK"
    : s.finished
      ? "COMPLETE"
      : timer
        ? "● LIVE"
        : s.time
          ? "PAUSED"
          : "STANDBY";
  $("run").textContent = timer ? "Ⅱ Pause" : "▶ Run";
  $("run").disabled = $("step").disabled = s.blocked || s.finished;
  $("add").disabled = s.blocked || s.finished || s.jobs.length >= 40;
  for (const key of setup)
    $(key).disabled = !!s.time || (key === "quantum" && s.policy !== "RR");
  const n = window.innerWidth < 600 ? 10 : 20,
    start = Math.max(0, s.time - n);
  $("timeline").innerHTML =
    s.cpus
      .map(
        (c, i) =>
          '<div class="track"><span>CPU ' +
          (i + 1) +
          "</span>" +
          Array.from({ length: n }, (_, j) => {
            const id = c.history[start + j];
            return id
              ? '<i title="Tick ' +
                  (start + j) +
                  " · P" +
                  id +
                  '" style="background:' +
                  color(id) +
                  ';color:#211d36">' +
                  id +
                  "</i>"
              : "<i>" + (id === 0 ? "–" : "·") + "</i>";
          }).join("") +
          "</div>",
      )
      .join("") +
    "<small>Ticks " +
    start +
    " – " +
    (start + n - 1) +
    " &nbsp; / &nbsp; Cells show PID</small>";
  $("queue").innerHTML = s.queue.map((p) => pill(p.id)).join(" ") || "—";
  $("jobs").innerHTML = s.jobs
    .map(
      (p) =>
        "<tr><td>" +
        pill(p.id) +
        "</td><td>" +
        p.state +
        " " +
        (p.reason || "") +
        "</td><td>" +
        p.arrival +
        "</td><td>" +
        p.left +
        " / " +
        p.burst +
        "</td><td>" +
        p.priority +
        "</td><td>" +
        p.mb +
        "</td><td>" +
        p.wait +
        "</td><td>" +
        (!p.end && p.pages.length ? p.pages.join(" · ") : "—") +
        "</td></tr>",
    )
    .join("");
  const r = s.ram,
    holes = r.holes().map((h) => h.size),
    free = holes.reduce((a, b) => a + b, 0),
    max = Math.max(0, ...holes);
  $("used").textContent = r.size - free + " / " + r.size + " MB";
  $("memory").innerHTML = r.blocks
    .map(
      (b) =>
        '<div title="P' +
        b.id +
        " · " +
        b.size +
        ' MB" style="background:' +
        color(b.id) +
        ";left:" +
        (100 * b.start) / r.size +
        "%;width:" +
        (100 * b.size) / r.size +
        '%">P' +
        b.id +
        "</div>",
    )
    .join("");
  $("frag").textContent =
    "Largest hole " +
    max +
    " MB · Fragmented free space " +
    (free - max) +
    " MB";
  const stats = {
    "CPU utilization": Math.round(m.cpu * 100) + "%",
    "Mean RAM use": Math.round(m.ram * 100) + "%",
    Completed: m.done + " / " + s.jobs.length,
    Throughput: m.throughput.toFixed(2) + "/tick",
    "Avg. ready wait": m.wait.toFixed(1),
    "Avg. response": m.response.toFixed(1),
    "Avg. turnaround": m.turnaround.toFixed(1),
    "Context switches": s.switches,
    "Page faults": s.faults,
    "RAM delays": s.misses,
    "Waits > 12 ticks": m.starved,
    Deadlocks: s.deadlocks,
  };
  $("stats").innerHTML = Object.entries(stats)
    .map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>")
    .join("");
  $("locks").innerHTML = ["A", "B"]
    .map(
      (k) =>
        s.jobs
          .filter((p) => p.reason === k)
          .map((p) => pill(p.id) + " → ")
          .join("") +
        "Lock " +
        k +
        " → " +
        (s.owners[k] ? pill(s.owners[k]) : "free"),
    )
    .join("<br>");
  $("recover").hidden = !s.blocked;
  const lab = s.lab;
  const steps = [
    "Producer reads",
    "Producer writes",
    "Consumer reads",
    "Consumer writes",
  ];
  const protectedMode = lab.phase ? lab.mode : s.mutex;
  if (!protectedMode) [steps[1], steps[2]] = [steps[2], steps[1]];
  $("buffer").innerHTML =
    "Buffer count <b>" +
    lab.count +
    "</b> · Lost updates <b>" +
    lab.races +
    "</b><br>" +
    steps[lab.phase] +
    " next";
  $("log").innerHTML = s.log
    .map(([t, msg]) => "<div>[" + t + "] " + msg + "</div>")
    .join("");
  $("board").replaceChildren();
  if (!ranking.length) $("board").textContent = "Finish a run to rank.";
  for (const entry of ranking) {
    const row = document.createElement("div");
    row.textContent = entry.name + " · " + entry.score;
    $("board").append(row);
  }
}
function pause() {
  clearInterval(timer);
  timer = null;
}
function reset() {
  pause();
  const trap = $("mission").value === "Lock trap";
  $("mutex").checked = $("banker").checked = !trap;
  sim = new Simulation({
    policy: $("policy").value,
    fit: $("fit").value,
    cores: +$("cores").value,
    quantum: +$("quantum").value,
    banker: !trap,
    mutex: !trap,
  });
  if ($("mission").value === "Stress test") {
    const rand = (n) => Math.floor(Math.random() * n);
    for (let i = 0; i < 10; i++)
      sim.add(3 + rand(20), 2 + rand(8), 1 + rand(5), 50 + 50 * rand(7));
  }
  sim.admit();
  render();
}
function advance() {
  sim.tick();
  if (sim.blocked || sim.finished) pause();
  if (sim.finished) {
    const m = sim.metrics();
    ranking.push({
      name:
        $("mission").value + " / " + sim.policy + " / " + sim.cpus.length + "C",
      score: m.score,
    });
    ranking.sort((a, b) => b.score - a.score);
    ranking = ranking.slice(0, 5);
    try {
      localStorage.setItem("mania-v1", JSON.stringify(ranking));
    } catch {}
    $("summary").textContent =
      m.done +
      " jobs in " +
      sim.time +
      " ticks · " +
      m.score +
      " points · " +
      sim.deadlocks +
      " deadlocks · " +
      sim.lab.races +
      " lost updates";
    $("result").showModal();
  }
  render();
}
$("run").onclick = () => {
  if (timer) {
    pause();
    render();
  } else {
    timer = setInterval(advance, +$("speed").value);
    advance();
  }
};
$("speed").onchange = () => {
  if (timer) {
    pause();
    timer = setInterval(advance, +$("speed").value);
  }
};
$("step").onclick = () => {
  pause();
  advance();
};
$("again").onclick = () => {
  $("result").close();
  reset();
};
$("reset").onclick = reset;
$("mission").onchange = () => {
  $("policy").value = "RR";
  $("cores").value = "1";
  $("quantum").value = $("mission").value === "Lock trap" ? "1" : "2";
  reset();
};
for (const key of setup.slice(1))
  $(key).onchange = () => {
    if (key === "cores")
      sim.cpus = Array.from({ length: +$("cores").value }, () => ({
        history: [],
      }));
    else sim[key] = key === "quantum" ? +$(key).value : $(key).value;
    render();
  };
for (const k of ["banker", "mutex"])
  $(k).onchange = () => {
    sim[k] = $(k).checked;
    render();
  };
$("recover").onclick = () => {
  sim.recover();
  $("banker").checked = true;
  render();
};
$("help").onclick = () => {
  pause();
  render();
  $("guide").showModal();
};
$("add").onclick = () => {
  pause();
  render();
  $("create").showModal();
};
$("form").onsubmit = (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  sim.add(sim.time, +data.get("burst"), +data.get("priority"), +data.get("mb"));
  sim.admit();
  $("create").close();
  render();
};
window.onresize = render;
reset();
