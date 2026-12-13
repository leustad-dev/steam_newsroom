const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { PLUGIN_VERSION, compareVersions, selectRelease } = require('../.test-build/updates/releases.js');
const { PluginUpdates } = require('../.test-build/updates/updates.js');
// Update scenarios use a fixed synthetic installed version across future release bumps.
const selectFixtureRelease = payload => selectRelease(payload, '0.9.2');
const release = (tag = 'v0.9.3', extra = {}) => ({ tag_name: tag, draft: false, prerelease: true,
  published_at: '2026-12-13T12:00:00Z', html_url: 'https://evil.example/ignored',
  assets: [{ name: 'steam-newsroom.star', state: 'uploaded', size: 80000 }, { name: 'SHA256SUMS', state: 'uploaded', size: 100 }], ...extra });
const fixture = () => {
  let saved;
  const calls = { checks: 0, installs: 0 };
  const services = { releases: async () => { calls.checks++; return [release()]; },
    install: async () => { calls.installs++; return { ok: true }; },
    read: async () => saved, write: async value => { saved = structuredClone(value); } };
  return { calls, services };
};

test('update version matches both committed package and bundle metadata', () => {
  assert.equal(PLUGIN_VERSION, require('../package.json').version);
  assert.equal(PLUGIN_VERSION, /\nversion = "([^"]+)"/.exec(fs.readFileSync('millennium.toml', 'utf8'))[1]);
});

test('release comparison follows numeric and prerelease ordering', () => {
  for (const [first, second] of [['0.9.10','0.9.2'],['1.0.0','1.0.0-beta.9'],['1.0.0-beta.10','1.0.0-beta.2'],['1.0.0-rc.1','1.0.0-beta.9'],['1.0.0-beta.a','1.0.0-beta.1']]) {
    assert.equal(compareVersions(first, second), 1);
    assert.equal(compareVersions(second, first), -1);
  }
  assert.equal(compareVersions('v0.9.2','0.9.2'), 0);
  for (const invalid of ['v01.0.0','1.0','1.0.0-beta.01','v1.0.0/../evil','9'.repeat(90)]) assert.throws(() => compareVersions(invalid, '0.9.2'));
});

test('beta releases are eligible and links are generated for the fixed repository', () => {
  for (const payload of [[release()], JSON.stringify([release()])]) {
    const item = selectFixtureRelease(payload);
    assert.equal(item.version, '0.9.3');
    assert.equal(item.url, 'https://github.com/leustad-dev/steam_newsroom/releases/tag/v0.9.3');
  }
  assert.equal(selectFixtureRelease([release('v0.9.10'), release('v0.10.0')]).version, '0.10.0');
});

test('drafts, old versions, invalid tags and missing/oversized assets cannot offer installation', () => {
  for (const item of [release('v0.9.2'), release('v0.9.1'), release('v0.9.3',{draft:true}),release('../evil'),
    release('v0.9.3',{assets:[]}), release('v0.9.3',{assets:[{name:'steam-newsroom.star',state:'uploaded',size:80000}]}),
    release('v0.9.3',{assets:[{name:'steam-newsroom.star',state:'uploaded',size:16777217},{name:'SHA256SUMS',state:'uploaded',size:100}]})]) assert.equal(selectFixtureRelease([item]), undefined);
  assert.throws(() => selectFixtureRelease({error:'Offline'}), /Offline/);
  assert.throws(() => selectFixtureRelease('[broken'));
});

test('automatic checks cache across restart for 24 hours and a manual check bypasses the cache', async () => {
  let now = 10000;
  const { services, calls } = fixture();
  const first = new PluginUpdates(services, () => now, '0.9.2');
  await first.open(); await first.open();
  assert.equal(calls.checks, 1);
  const second = new PluginUpdates(services, () => now + 1000, '0.9.2');
  await second.open();
  assert.equal(calls.checks, 1);
  assert.equal(second.available.version, '0.9.3');
  await second.check(); assert.equal(calls.checks, 2);
  now += 24 * 60 * 60 * 1000;
  await first.open(); assert.equal(calls.checks, 3);
});

test('dismissal persists per version and newer releases are shown', async () => {
  const { services } = fixture();
  const first = new PluginUpdates(services, Date.now, '0.9.2'); await first.open(); first.dismiss();
  await new Promise(resolve => setImmediate(resolve));
  const second = new PluginUpdates(services, Date.now, '0.9.2'); await second.open(); assert.equal(second.available, undefined);
  services.releases = async () => [release('v0.9.4')];
  await second.check(); assert.equal(second.available.version, '0.9.4');
});

test('concurrent check requests share one download and repeated install clicks cannot duplicate installation', async () => {
  const { services, calls } = fixture();
  let finish;
  services.releases = () => { calls.checks++; return new Promise(resolve => { finish = resolve; }); };
  const updates = new PluginUpdates(services, Date.now, '0.9.2');
  const checks = [updates.open(), updates.open()];
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.checks, 1);
  finish([release()]); await Promise.all(checks);
  services.install = () => { calls.installs++; return new Promise(resolve => { finish = resolve; }); };
  const install = updates.install();
  await updates.install(); updates.dismiss();
  assert.equal(updates.installing, true); assert.equal(calls.installs, 1); assert.ok(updates.available);
  finish({ok:true}); await install;
  assert.equal(updates.installed, true);
  await updates.install(); assert.equal(calls.installs, 1);
});

test('failed installation retains its release and supports retry without claiming success', async () => {
  const { services } = fixture();
  const updates = new PluginUpdates(services, Date.now, '0.9.2'); await updates.open();
  services.install = async () => '{"error":"Checksum mismatch"}';
  await updates.install();
  assert.equal(updates.installed, false); assert.equal(updates.installing, false);
  assert.match(updates.error, /Checksum/); assert.ok(updates.available);
  services.install = async () => ({ok:true}); await updates.install(); assert.equal(updates.installed, true);
});

test('preference corruption and failed release checks leave normal operation available', async () => {
  const { services } = fixture();
  services.read = async () => '[broken';
  const updates = new PluginUpdates(services, Date.now, '0.9.2'); await updates.open(); assert.ok(updates.available);
  services.releases = async () => { throw Error('Offline'); };
  await updates.check(); assert.match(updates.error, /Offline/); assert.equal(updates.checking, false);
  assert.ok(updates.available);
});

test('Lua updater validates downloads, redirects, checksums, backup and atomic replacement failures', context => {
  if (spawnSync('luajit',['-v']).error?.code === 'ENOENT') return context.skip('LuaJIT is required.');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'newsroom-updater-'));
  const data = Buffer.concat([Buffer.from('test plugin bundle\0'), Buffer.from(Array.from({length:300}, (_,i)=>i%256))]);
  fs.writeFileSync(path.join(directory,'asset.bin'),data);
  const checksum = crypto.createHash('sha256').update(data).digest('hex');
  try {
    const run = spawnSync('luajit',['tests/updater.test.lua',directory,checksum],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    assert.match(run.stdout,/Updater contracts passed/);
  } finally { fs.rmSync(directory,{recursive:true,force:true}); }
});
