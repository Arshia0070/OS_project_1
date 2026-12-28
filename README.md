# Mania OS | Operating Systems Simulator

Run five competing processes on 800 MB of RAM. Pick a scheduler, watch the CPU timeline, and see how a single change to the time slice can create a deadlock.

An AI-assisted implementation of a university operating systems assignment. The game runs locally with plain HTML, CSS and JavaScript. All scheduling, allocation and synchronization logic is implemented in the repository.

![Classic mission after seven ticks](game.png)

## Play

Download and extract the repository and open **index.html** in a modern browser. If local files are restricted, run `python3 -m http.server 8000 --bind 127.0.0.1` in the project folder and visit http://127.0.0.1:8000.

1. **Classic** — Press Run. Compare the results with another scheduling policy after Reset. Step pauses playback and advances one tick.
2. **Lock trap** — With the preset controls, step four times. Follow the arrows from P1 to B to P2 to A and back to P1. Enable the mutex, roll back P2 and press Run. Replay with Banker enabled from the start to prevent the cycle.
3. **Stress test** — Ten randomized jobs join the five original processes. Try four cores and Best fit. Use + Process to inject another job during execution. Reset generates a fresh workload.

## Technical report

The simulation engine in [engine.js](engine.js) runs independently of the browser. [ui.js](ui.js) draws the skyline with Canvas, renders snapshots, and stores the top five scores locally when storage is available.

Each tick admits arrivals, dispatches one job per available core, charges waiting time to the remaining ready queue, advances a shared counter experiment and releases completed jobs. Arrivals at the next boundary enter before expired Round Robin slices. FCFS, shortest job first and priority are nonpreemptive. Equal keys preserve queue order. A context switch counts a change of PID on a core.

Memory uses address-ordered blocks. First fit takes the first adequate hole, Best fit the smallest and Worst fit the largest. Recomputing holes after release merges adjacent free regions. Fragmentation is total free space minus the largest hole. A separate FIFO model tracks three frames per process using the repeating reference string 0,1,0,2,3,1,0,3. Faults affect score without modeling disk latency.

P1 requests A then B. P2 requests B then A. Both hold locks until exit. The single-instance Banker check tentatively grants a request and looks for a safe completion order. If avoidance is off, a two-way cycle pauses the simulation. Recovery releases P2's locks and restarts its burst. The producer and consumer share a simulated item count. Without a mutex both read the old count before writing. The game records a lost update and restores the counter for the next trial. Mutex changes take effect at the next four-tick transaction.

### Classic results

One core, First fit, both protections enabled. All four runs used 23 ticks at 100% CPU utilization and completed 0.217 jobs per tick.

| Scheduler | Mean ready wait | Mean response | Mean turnaround | Score |
|---|---:|---:|---:|---:|
| Round Robin, slice 2 | 2.0 | 5.6 | 11.6 | 849 |
| FCFS | 6.4 | 8.2 | 12.8 | 834 |
| Shortest job first | 4.8 | 7.6 | 12.2 | 835 |
| Priority | 7.4 | 9.2 | 13.8 | 811 |

Round Robin let P3 finish by tick four while P2 waited for a lock. Ready wait excludes lock and RAM delays. Response measures arrival to first CPU service, and turnaround measures arrival to completion. The score therefore rewards a short ready queue even when a job is blocked. Compare runs with equivalent workloads.

Points equal 600 times completion fraction, 200 times CPU utilization, 100 times mean RAM utilization and 100 times throughput, added together. Deductions are 5 per mean ready tick, 20 per job waiting over 12 ready ticks, 100 per deadlock, 30 per lost update, 10 per delayed RAM admission and 1 per page fault. The result is rounded and floored at zero.

### Verification

Run `node --test` with Node.js 20 or newer. The suite covers the Classic timeline and metrics, rollback, counter races, memory placement, FIFO eviction and 36 combinations of schedulers, allocators and core counts under a fixed 25-job workload. The browser demo uses simulated processes and locks throughout. It never schedules host processes or modifies system resources.
