import type { NewsIndex } from './news';

export type ScanResults = Record<string, 'success' | 'error'>;

/** Current-cycle results take precedence over the cached posts kept visible during refresh. */
export function scanProgress(games: ReadonlyArray<{ appId: string; name: string }>, news: NewsIndex, results?: ScanResults) {
  const rows = games.map(game => {
    const entry = news[game.appId];
    const status = results ? results[game.appId] ?? 'pending'
      : entry ? entry.status === 'error' ? 'error' : 'success' : 'pending';
    const detail = status === 'pending' ? 'Waiting to be checked'
      : status === 'error' ? entry?.error ?? 'News check failed'
        : entry?.complete ? 'Checked successfully' : 'Checked with partial news coverage';
    return { ...game, status, detail };
  });
  const successful = rows.filter(row => row.status === 'success').length;
  const failed = rows.filter(row => row.status === 'error').length;
  return { rows, successful, failed, checked: successful + failed, pending: rows.length - successful - failed };
}
