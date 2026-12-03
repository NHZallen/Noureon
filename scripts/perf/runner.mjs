// The way every benchmark is run: a few warm-up rounds, then measured rounds; the median (not the mean, a slow round by the machine does not move it), the smallest and the largest are kept,
// and the output of the work is fingerprinted, so a change that makes it faster by making it wrong is seen at once.
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const fingerprint = (value) => createHash('sha1').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex').slice(0, 12);
const median = (values) => { const sorted = [...values].sort((a, b) => a - b); const mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };

/** `bench`: { name, setup() -> context, run(context) -> output, rounds?, warmup? }. Returns { name, median, min, max, rounds, output }. */
export function runBench(bench, { rounds = bench.rounds || 9, warmup = bench.warmup ?? 2 } = {}) {
  const context = bench.setup ? bench.setup() : undefined;
  let output;
  for (let index = 0; index < warmup; index += 1) output = bench.run(context);
  const times = [];
  for (let index = 0; index < rounds; index += 1) {
    const before = bench.prepare ? bench.prepare(context) : undefined;
    const t0 = performance.now();
    output = bench.run(context, before);
    times.push(performance.now() - t0);
  }
  return { name: bench.name, median: Number(median(times).toFixed(3)), min: Number(Math.min(...times).toFixed(3)), max: Number(Math.max(...times).toFixed(3)), rounds, output: fingerprint(output) };
}
