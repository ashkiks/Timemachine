import { useMemo, useState } from 'react';
import { CodeEditor, type SampleName } from './components/CodeEditor';
import { BugFinder } from './components/BugFinder';
import { Inspector } from './components/Inspector';
import { Timeline } from './components/Timeline';
import { detectBugs, type BugReport } from './engine/bugFinder';
import { ExecutionLimitError, interpret } from './engine/interpreter';
import { replay } from './engine/replay';
import type { Event, Language } from './engine/types';
import bugSample from './samples/bug.tscript?raw';
import loopSample from './samples/loop.tscript?raw';

const samples: Record<Language, Record<SampleName, string>> = {
  c: { loop: loopSample, bug: bugSample },
  cpp: {
    loop: 'for (int i = 0; i < 5; i++) {\n  int total = i * 2;\n  cout << total;\n}',
    bug: 'for (int i = 0; i <= 5; i++) {\n  int value = 5 - i;\n  cout << value;\n}',
  },
  java: {
    loop: 'for (int i = 0; i < 5; i++) {\n  int total = i * 2;\n  System.out.println(total);\n}',
    bug: 'for (int i = 0; i <= 5; i++) {\n  int value = 5 - i;\n  System.out.println(value);\n}',
  },
  python: {
    loop: 'for i in range(5):\n  total = i * 2\n  print(total)',
    bug: 'for i in range(1, 7):\n  value = 5 - i\n  print(value)',
  },
};

const languageExtensions: Record<Language, string> = {
  c: 'c',
  cpp: 'cpp',
  java: 'java',
  python: 'py',
};

function App() {
  const [language, setLanguage] = useState<Language>('c');
  const [sample, setSample] = useState<SampleName>('loop');
  const [source, setSource] = useState(samples.c.loop);
  const [events, setEvents] = useState<Event[]>([]);
  const [bugReports, setBugReports] = useState<BugReport[]>([]);
  const [operation, setOperation] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const state = useMemo(() => replay(events, operation), [events, operation]);

  const clearExecution = () => {
    setEvents([]);
    setBugReports([]);
    setOperation(0);
    setError(null);
  };

  const updateSource = (nextSource: string) => {
    setSource(nextSource);
    clearExecution();
  };

  const selectSample = (name: SampleName) => {
    setSample(name);
    updateSource(samples[language][name]);
  };

  const selectLanguage = (nextLanguage: Language) => {
    setLanguage(nextLanguage);
    updateSource(samples[nextLanguage][sample]);
  };

  const runProgram = () => {
    setError(null);
    try {
      const nextEvents = interpret(source, language);
      setEvents(nextEvents);
      setBugReports(detectBugs(nextEvents, source, language));
      setOperation(nextEvents.length);
      setError(null);
    } catch (runError) {
      const partialEvents = runError instanceof ExecutionLimitError ? runError.events : [];
      setEvents(partialEvents);
      setBugReports(detectBugs(partialEvents, source, language));
      setOperation(partialEvents.length);
      setError(runError instanceof Error ? runError.message : 'The program could not be run.');
    }
  };

  const onJumpToBlame = (variableName: string) => {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];
      if (event.op <= operation && event.type === 'assign' && event.name === variableName) {
        setOperation(event.op);
        return;
      }
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="Time Machine home">
          <span className="brand-mark" aria-hidden="true">↶</span>
          <span>time machine</span>
        </a>
        <span className="project-label">LOOP VISUALIZER</span>
      </header>

      <main className="app-main">
        <section className="workspace-heading" aria-labelledby="workspace-title">
          <div>
            <span className="eyebrow">A small step through time</span>
            <h1 id="workspace-title">Run. Rewind. Understand.</h1>
            <p>Trace loop iterations and variable changes across C, C++, Java, and Python.</p>
          </div>
        </section>

        <section className="debugger-grid" aria-label="Loop visualizer workspace">
          <CodeEditor
            fileName={`${sample}.${languageExtensions[language]}`}
            value={source}
            language={language}
            sample={sample}
            onChange={updateSource}
            onRun={runProgram}
            onSelectSample={selectSample}
            onSelectLanguage={selectLanguage}
          />
          <div className="inspector-column">
            {error && (
              <div className="run-error" role="alert">
                <span className="error-icon" aria-hidden="true">!</span>
                <span>{error}</span>
              </div>
            )}
            <BugFinder reports={bugReports} eventCount={events.length} onSeek={setOperation} />
            <Inspector
              state={state}
              events={events}
              operation={operation}
              onJumpToBlame={onJumpToBlame}
            />
          </div>
        </section>

        <Timeline events={events} operation={operation} onSeek={setOperation} />
      </main>
    </div>
  );
}

export default App;