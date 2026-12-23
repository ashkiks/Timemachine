import type { BugReport } from '../engine/bugFinder';

interface BugFinderProps {
  reports: BugReport[];
  eventCount: number;
  onSeek: (operation: number) => void;
}

export function BugFinder({ reports, eventCount, onSeek }: BugFinderProps) {
  if (reports.length === 0) return null;

  return (
    <section className="panel bug-finder" aria-labelledby="bug-finder-title">
      <div className="bug-finder-heading">
        <h2 id="bug-finder-title">Bug Finder</h2>
        <span>{reports.length} {reports.length === 1 ? 'finding' : 'findings'}</span>
      </div>
      <ul className="bug-report-list">
        {reports.map((report) => (
          <li className={`bug-report bug-report-${report.severity}`} key={report.id}>
            <button
              type="button"
              className="bug-report-button"
              onClick={() => onSeek(Math.max(0, Math.min(eventCount, report.op ?? 0)))}
              aria-label={`Jump to ${report.title}${report.line ? ` on line ${report.line}` : ''}`}
            >
              <span className="bug-report-indicator" aria-hidden="true">!</span>
              <span className="bug-report-copy">
                <strong>{report.title}</strong>
                <span>{report.detail}</span>
                {report.line !== undefined && <small>Line {report.line}</small>}
              </span>
              <span className="bug-report-jump" aria-hidden="true">↗</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}