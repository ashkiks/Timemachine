import type { Event } from '../engine/types';

interface TimelineProps {
  events: Event[];
  operation: number;
  onSeek: (operation: number) => void;
}

export function Timeline({ events, operation, onSeek }: TimelineProps) {
  const currentEvent = operation > 0 ? events[operation - 1] : undefined;

  return (
    <section className="panel timeline-panel" aria-label="Execution timeline">
      <div className="panel-header timeline-header">
        <div>
          <span className="panel-title">Execution timeline</span>
          <span className="event-count">{events.length} {events.length === 1 ? 'operation' : 'operations'}</span>
        </div>
        <span className="operation-counter">OP {operation} <span>/ {events.length}</span></span>
      </div>

      <div className="timeline-controls">
        <button
          className="step-button"
          type="button"
          aria-label="Jump to start"
          disabled={events.length === 0 || operation === 0}
          onClick={() => onSeek(0)}
        >
          ⏮
        </button>
        <button
          className="step-button"
          type="button"
          aria-label="Step backward"
          disabled={events.length === 0 || operation === 0}
          onClick={() => onSeek(Math.max(0, operation - 1))}
        >
          ◀
        </button>
        <input
          className="timeline-range"
          type="range"
          min={0}
          max={events.length}
          step={1}
          value={operation}
          aria-label="Execution operation"
          disabled={events.length === 0}
          onChange={(event) => onSeek(Number(event.currentTarget.value))}
        />
        <button
          className="step-button"
          type="button"
          aria-label="Step forward"
          disabled={events.length === 0 || operation >= events.length}
          onClick={() => onSeek(Math.min(events.length, operation + 1))}
        >
          ▶
        </button>
        <button
          className="step-button"
          type="button"
          aria-label="Jump to end"
          disabled={events.length === 0 || operation >= events.length}
          onClick={() => onSeek(events.length)}
        >
          ⏭
        </button>
      </div>

      <div className="timeline-details" aria-live="polite">
        <span className="timeline-start">START</span>
        {currentEvent ? (
          <span className="current-event">{describeEvent(currentEvent)}</span>
        ) : (
          <span className="current-event empty-event">{events.length ? 'Before execution' : 'Run a program to create a timeline'}</span>
        )}
        <span className="timeline-end">END</span>
      </div>
    </section>
  );
}

function describeEvent(event: Event): string {
  switch (event.type) {
    case 'iteration':
      return `Loop ${event.loopId} · iteration ${event.iteration} (${event.lang === 'cpp' ? 'C++' : event.lang.toUpperCase()})`;
    case 'assign':
      return `${event.fn}: ${event.name} = ${event.value}`;
    case 'cond':
      return `${event.fn}: ${event.expr} → ${event.result ? 'true' : 'false'}`;
    case 'enter':
      return `Enter ${event.fn}()`;
    case 'exit':
      return `Exit ${event.fn}()`;
  }
}