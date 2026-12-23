import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const server = await createServer({
  appType: 'custom',
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true },
});
const { interpret } = await server.ssrLoadModule('/src/engine/interpreter.ts');
const { replay } = await server.ssrLoadModule('/src/engine/replay.ts');
await server.close();

const programs = [
  {
    language: 'cpp',
    source: `int sum = 0;
int i = 0;
while (i <= 5) {
  sum = sum + i;
  i = i + 1;
}
int result = sum;
cout << result;`,
    expected: { sum: 15, i: 6, result: 15 },
  },
  {
    language: 'c',
    source: `int runningTotal = 0;
int counter = 0;
while (counter < 3) {
  runningTotal += counter;
  counter = counter + 1;
}
int afterLoop = runningTotal + counter;
printf("%d", afterLoop);`,
    expected: { runningTotal: 3, counter: 3, afterLoop: 6 },
  },
  {
    language: 'java',
    source: `int accumulated = 0;
int stepIndex = 0;
while (stepIndex < 3) {
  accumulated = accumulated + stepIndex;
  stepIndex = stepIndex + 1;
}
int completed = accumulated + stepIndex;
System.out.println(completed);`,
    expected: { accumulated: 3, stepIndex: 3, completed: 6 },
  },
  {
    language: 'python',
    source: `running_total = 0
index = 0
while index < 3:
  running_total = running_total + index
  index = index + 1
after_loop = running_total + index
print(after_loop)`,
    expected: { running_total: 3, index: 3, after_loop: 6 },
  },
];

test('executes top-level variables before, inside, and after loops in all supported languages', () => {
  for (const program of programs) {
    const events = interpret(program.source, program.language);
    const state = replay(events, events.length);

    assert.deepEqual(state.variables, program.expected, program.language);
  }
});