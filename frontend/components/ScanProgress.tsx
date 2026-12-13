import { DialogButton } from 'millennium';
import { useRef, useState } from 'react';
import type { NewsIndex } from '../news/news';
import { scanProgress, type ScanResults } from '../news/scanProgress';

export function ScanProgress({ games, news, results, scanning, paused, restoring, incomplete, hasFailures, showFailures, onDetails }: {
  games: ReadonlyArray<{ appId: string; name: string }>;
  news: NewsIndex;
  results?: ScanResults;
  scanning: boolean;
  paused: boolean;
  restoring: boolean;
  incomplete: number;
  hasFailures: boolean;
  showFailures: boolean;
  onDetails: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const drag = useRef({ x: 0, y: 0, moved: false, scrollbar: false });
  const progress = scanProgress(games, news, results);
  const heading = restoring ? 'Restoring saved news' : scanning ? 'Checking news' : paused ? 'News checks paused' : 'News checks';
  const counts = <div className="nr-scan-counts">
    <span className="nr-scan-success">{progress.successful} successful</span>
    <span className="nr-scan-error">{progress.failed} failed</span>
    <span className="nr-scan-pending">{progress.pending} pending</span>
    {incomplete > 0 && <span>{incomplete} partial coverage</span>}
  </div>;
  const details = hasFailures && <DialogButton className="nr-link" aria-expanded={showFailures} onClick={onDetails}>
    {showFailures ? 'Hide details' : 'View details'}
  </DialogButton>;
  const toggle = () => setCollapsed(value => !value);

  return <section className={`nr-scan${collapsed ? ' nr-scan-collapsed' : ''}`} aria-label="News check progress"
    onClick={event => {
      if ((event.target as Element).closest('button') || window.getSelection()?.toString()) return;
      toggle();
    }}>
    <DialogButton className="nr-link nr-scan-toggle" aria-expanded={!collapsed} aria-controls="nr-scan-expanded"
      aria-label={collapsed ? 'Expand news check progress' : 'Collapse news check progress'} onClick={toggle}>
      <span aria-hidden="true">{collapsed ? 'Expand ⌄' : '⌃'}</span>
    </DialogButton>
    <div id="nr-scan-expanded" className="nr-scan-expanded" aria-hidden={collapsed} inert={collapsed}>
      <div>
        <div className="nr-scan-layout">
          <div className="nr-scan-graph">
            <div className="nr-scan-scroll" tabIndex={0} aria-label="Game news checks. Scroll for more games."
              onPointerDown={event => {
                const bounds = event.currentTarget.getBoundingClientRect();
                drag.current = { x: event.clientX, y: event.clientY, moved: false,
                  scrollbar: event.clientX >= bounds.left + event.currentTarget.clientWidth };
              }}
              onPointerMove={event => {
                if (event.buttons && Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) > 5) drag.current.moved = true;
              }}
              onClick={event => { if (drag.current.moved || drag.current.scrollbar) event.stopPropagation(); }}>
              <div className="nr-scan-tiles">
                {progress.rows.map(game => <span key={game.appId} className={`nr-scan-tile nr-scan-${game.status}`}
                  title={`${game.name} — ${game.detail}`} role="img" aria-label={`${game.name} — ${game.detail}`} />)}
              </div>
            </div>
            <div className="nr-scan-hint"><span>Scroll within the graph to see more games</span><span>{games.length} games</span></div>
          </div>
          <div className="nr-scan-summary">
            <strong className="nr-scan-title">{heading}</strong>
            <span className="nr-scan-total" role="status">{progress.checked} / {games.length} checked</span>
            {counts}
            {details}
          </div>
        </div>
      </div>
    </div>
    <div className="nr-scan-compact" aria-hidden={!collapsed} inert={!collapsed}>
      <div className="nr-scan-compact-row">
        <strong className="nr-scan-title">{heading}</strong>
        <span>{progress.checked} / {games.length} checked</span>
        {counts}
        {details}
      </div>
    </div>
  </section>;
}
