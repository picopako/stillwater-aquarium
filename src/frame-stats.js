// Fixed-size, allocation-free timing on the frame path. XR times are monotonic ms.
export function createFrameStats() {
  const histogram = new Uint32Array(50001); // 0.1 ms bins, through 5 s
  let last, samples, total, max, stalls, overflow;
  function reset() {
    last = null;
    samples = total = max = stalls = overflow = 0;
    histogram.fill(0);
  }
  reset();
  return {
    reset,
    interrupt() { last = null; },
    record(now) {
      if (!Number.isFinite(now)) return;
      const interval = last === null ? 0 : now - last;
      last = now;
      if (interval <= 0) return;
      samples++; total += interval;
      max = Math.max(max, interval);
      if (interval >= 50) stalls++;
      if (interval > 5000) overflow++;
      else histogram[Math.round(interval * 10)]++;
    },
    report() {
      const rank = Math.ceil(samples * 0.95);
      let seen = 0, p95Ms = null;
      if (rank > 0) for (let i = 0; i < histogram.length; i++) {
        seen += histogram[i];
        if (seen >= rank) { p95Ms = i / 10; break; }
      }
      return { samples, avgFps: samples ? samples * 1000 / total : null, p95Ms, maxMs: samples ? max : null, stalls50Ms: stalls, overflow };
    },
  };
}
