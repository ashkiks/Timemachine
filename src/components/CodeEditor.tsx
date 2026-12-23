import { useRef, type UIEvent } from 'react';
import type { Language } from '../engine/types';

export type SampleName = 'loop' | 'bug';

interface CodeEditorProps {
  fileName: string;
  value: string;
  language: Language;
  sample: SampleName;
  onChange: (value: string) => void;
  onRun: () => void;
  onSelectSample: (name: SampleName) => void;
  onSelectLanguage: (language: Language) => void;
}

export function CodeEditor({
  fileName,
  value,
  language,
  sample,
  onChange,
  onRun,
  onSelectSample,
  onSelectLanguage,
}: CodeEditorProps) {
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const lines = value.split('\n').length;
  const languageLabel = language === 'cpp' ? 'C++' : language.toUpperCase();

  const syncLineNumbers = (event: UIEvent<HTMLTextAreaElement>) => {
    if (lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = event.currentTarget.scrollTop;
    }
  };

  return (
    <section className="panel editor-panel" aria-label="Program source editor">
      <div className="panel-header editor-header">
        <div className="file-name">
          <span className="file-icon" aria-hidden="true">◈</span>
          <span>{fileName}</span>
        </div>
        <div className="editor-header-actions">
          <select
            className="sample-select"
            aria-label="Load a loop sample"
            value={sample}
            onChange={(event) => onSelectSample(event.currentTarget.value as SampleName)}
          >
            <option value="loop">loop</option>
            <option value="bug">bug</option>
          </select>
          <select
            className="sample-select"
            aria-label="Select a programming language"
            value={language}
            onChange={(event) => onSelectLanguage(event.currentTarget.value as Language)}
          >
            <option value="c">C</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
            <option value="python">Python</option>
          </select>
          <span className="language-badge">{languageLabel}</span>
        </div>
      </div>

      <div className="editor-body">
        <div className="line-numbers" ref={lineNumbersRef} aria-hidden="true">
          {Array.from({ length: lines }, (_, index) => (
            <span key={index}>{index + 1}</span>
          ))}
        </div>
        <textarea
          className="code-input"
          aria-label="Program source code"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          onScroll={syncLineNumbers}
          wrap="off"
        />
      </div>

      <div className="editor-footer">
        <span className="editor-hint">{languageLabel} · client-side loop execution</span>
        <button className="run-button" type="button" onClick={onRun}>
          <span aria-hidden="true">▶</span>
          Run program
        </button>
      </div>
    </section>
  );
}