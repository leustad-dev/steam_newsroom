const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scanProgress } = require('../.test-build/news/scanProgress.js');
const { NewsroomSession } = require('../.test-build/news/session.js');
const { FavoritesSession } = require('../.test-build/favorites/favorites.js');
const settle = () => new Promise(resolve => setImmediate(resolve));
const empty = appId => ({ appnews: { appid: Number(appId), newsitems: [] } });
const host = () => ({
  App: { m_CurrentUser: { strSteamID: '76561198000000001' } },
  appStore: { m_bIsInitialized: true, allApps: [570, 730, 440].map(appid => ({
    appid, app_type: 1, display_name: `Game ${appid}`, BIsOwned: () => true, BIsBorrowed: () => false,
  })) },
});

test('large scan graphs keep one stable result per eligible game and current-cycle counts', () => {
  const games = Array.from({ length: 824 }, (_, i) => ({ appId: String(i + 1), name: `Game ${i + 1}` }));
  const cached = Object.fromEntries(games.map(game => [game.appId, { status: 'ready', posts: [], complete: true }]));
  const progress = scanProgress(games, cached, { 1: 'success', 2: 'error' });
  assert.equal(progress.rows.length, 824);
  assert.equal(progress.successful, 1);
  assert.equal(progress.failed, 1);
  assert.equal(progress.pending, 822);
  assert.deepEqual(progress.rows.map(row => row.appId), games.map(game => game.appId));
  assert.equal(scanProgress([], {}, {}).checked, 0);
});

test('saved results remain visible before the first refresh and explain partial coverage', () => {
  const games = [{ appId: '570', name: 'Dota 2' }];
  const cached = { 570: { status: 'ready', posts: [], complete: false } };
  assert.equal(scanProgress(games, cached).successful, 1);
  assert.match(scanProgress(games, cached).rows[0].detail, /partial/);
  assert.equal(scanProgress(games, cached, {}).pending, 1);
});

test('library refresh resets scan colors without dropping cached news and ignores canceled results', async () => {
  let pending = false;
  const requests = [];
  const session = new NewsroomSession(host, id => pending ? new Promise(resolve => requests.push({ id, resolve })) : Promise.resolve(empty(id)), () => {});
  session.tick(); await settle();
  assert.equal(Object.values(session.scanResults).filter(value => value === 'success').length, 3);
  pending = true; session.refreshNews();
  assert.deepEqual(session.scanResults, {});
  assert.equal(Object.keys(session.news).length, 3);
  requests[0].resolve(empty(requests[0].id)); await settle();
  assert.equal(Object.keys(session.scanResults).length, 1);
  session.setIgnored('76561198000000001', new Set([requests[1].id]), true);
  requests[1].resolve(empty(requests[1].id)); await settle();
  assert.deepEqual(session.scanResults, {});
  session.dispose();
});

test('paused scans keep unattempted rectangles pending while failure details remain available', async () => {
  const session = new NewsroomSession(host, async () => {
    throw new (require('../.test-build/news/news.js').NewsSourceError)('Rate limited', 429);
  }, () => {});
  session.tick(); await settle();
  const progress = scanProgress(session.library.snapshot.games, session.news, session.scanResults);
  assert.equal(session.paused, true);
  assert.equal(progress.failed, session.completed);
  assert.ok(progress.pending > 0);
  assert.match(session.news['730'].error, /Not checked|Rate limited/);
  session.dispose();
});

test('Favorites refresh resets colors independently and clears progress on account changes', async () => {
  let pending = false;
  const session = new FavoritesSession({ read: async () => ({ version: 1, games: [{ appId: '570', name: 'Dota 2' }] }), write: async () => {} },
    id => pending ? new Promise(() => {}) : Promise.resolve(empty(id)));
  session.setAccount('A'); await settle();
  assert.equal(session.scanResults['570'], 'success');
  pending = true; void session.refresh();
  assert.deepEqual(session.scanResults, {});
  assert.equal(session.news['570'].status, 'ready');
  session.setAccount('B');
  assert.equal(session.scanResults, undefined);
  session.dispose();
});
