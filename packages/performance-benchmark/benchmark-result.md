# SpaceGraphJS Performance Benchmark ✅ PASS

**Timestamp:** 2026-12-06T00:55:22.544Z
**Platform:** linux | CPU: unknown | GPU: unknown

## Configuration

- Nodes: 1000
- Duration: 5000ms
- Target FPS: 60

## Results

| Metric          | Avg     | P50      | P95     | P99     | Min  | Max      |
| --------------- | ------- | -------- | ------- | ------- | ---- | -------- |
| FPS             | 14652.8 | Infinity | 10000.0 | 10000.0 | 95.2 | Infinity |
| Frame Time (ms) | 0.07    | 0.00     | 0.10    | 0.10    | 0.00 | 10.50    |
| CPU Time (ms)   | 0.02    | 0.02     | 0.02    | 0.03    | 0.00 | 0.10     |
| GPU Time (ms)   | 0.00    | 0.00     | 0.00    | 0.00    | 0.00 | 0.00     |
| Draw Calls      | 0       | -        | -       | -       | -    | 0        |
| Triangles (K)   | 0.0     | -        | -       | -       | -    | 0.0      |

## Thresholds

| Check          | Value   | Limit     | Status |
| -------------- | ------- | --------- | ------ |
| P99 Frame Time | 0.10ms  | ≤ 16.67ms | ✅     |
| P99 GPU Time   | 0.00ms  | ≤ 12ms    | ✅     |
| Avg FPS        | 14652.8 | ≥ 60      | ✅     |

## Summary

All thresholds passed.
