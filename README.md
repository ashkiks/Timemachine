# Time Machine

A browser-based time-travel debugger and loop visualizer for C, C++, Java, and Python.

Write a loop, run it, and scrub backward and forward through every iteration, variable mutation, and condition check. It also flags common loop bugs like off-by-one bounds and infinite loops.

## Features

- Supports loops in C, C++, Java, and Python (loop-only subset).
- Records every operation as an event in an append-only log.
- Scrub the timeline or step one operation at a time.
- Shows variable values at any historical operation.
- Click a variable to see its value history as a sparkline, or jump to the operation that last wrote it.
- Shows loop nesting aligned with the timeline.
- Bug Finder detects off-by-one bounds, dead loops, infinite loops, and accumulator overwrites, linking each warning to the exact operation.
- Runs entirely client-side. No backend.

## How it works

Every operation emits an event:

```ts
type Event =
  | { op: number; type: 'iteration'; loopId: number; iteration: number; lang: Lang }
  | { op: number; type: 'assign'; name: string; value: number; fn: string }
  | { op: number; type: 'cond'; expr: string; result: boolean; fn: string }
  | { op: number; type: 'enter'; fn: string }
  | { op: number; type: 'exit'; fn: string };
