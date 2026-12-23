import type { ReplayState } from '../engine/replay';
import type { Event } from '../engine/types';

interface InspectorProps {
  state: ReplayState;
  events: Event[];
  operation: number;
  onJumpToBlame: (variableName: string) => void;
}

export function Inspector({ state, events, operation, onJumpToBlame }: InspectorProps) {
  const variables = Object.entries(state.variables).sort(([left], [right]) => left.localeCompare(right));
  const callStack = [...state.callStack].reverse();

  return (
    <aside className="panel inspector-panel" aria-label="Program state inspector">
      <div className="panel-header inspector-header">
        <span className="panel-title">State inspector</span>
        <span className="inspector-op">OP {state.op}</span>
      </div>

      <div className="inspector-content">
        <section className="inspector-section" aria-labelledby="variables-title">
          <div className="section-heading">
            <h2 id="variables-title">Variables</h2>
            <span>{variables.length}</span>
          </div>
          {variables.length ? (
            <div className="variable-list">
              {variables.map(([name, value]) => (
                <div className="variable-row" key={name}>
                  <span className="variable-name">{name}</span>
                  <span className="variable-value-group">
                    <span className="variable-value">{value}</span>
                    <button
                      className="blame-button"
                      type="button"
                      aria-label={`Jump to last assignment of ${name}`}
                      title={`Jump to last assignment of ${name}`}
                      disabled={findLastAssignment(events, operation, name) === undefined}
                      onClick={() => onJumpToBlame(name)}
                    >
                      ⤺
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="inspector-empty">Variables appear as the program runs.</p>
          )}
        </section>

        <section className="inspector-section call-stack-section" aria-labelledby="call-stack-title">
          <div className="section-heading">
            <h2 id="call-stack-title">Call stack</h2>
            <span>{callStack.length}</span>
          </div>
          {callStack.length ? (
            <ol className="call-stack-list">
              {callStack.map((fn, index) => (
                <li className={index === 0 ? 'call-frame current-frame' : 'call-frame'} key={`${fn}-${index}`}>
                  <span className="frame-index">{callStack.length - index}</span>
                  <span>{fn}()</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="inspector-empty">No active function calls.</p>
          )}
        </section>

        {state.lastCondition && (
          <section className="branch-readout" aria-live="polite">
            <span>Last condition · {state.lastCondition.expr}</span>
            <strong className={state.lastCondition.result ? 'branch-taken' : 'branch-skipped'}>
              {state.lastCondition.result ? 'True' : 'False'}
            </strong>
          </section>
        )}
      </div>
    </aside>
  );
}

function findLastAssignment(events: Event[], operation: number, name: string): number | undefined {
  for (let index = Math.min(operation, events.length) - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.op <= operation && event.type === 'assign' && event.name === name) {
      return event.op;
    }
  }
  return undefined;
}