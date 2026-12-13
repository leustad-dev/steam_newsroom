export const PLUGIN_VERSION = '0.9.3';
export const RELEASE_ROOT = 'https://github.com/leustad-dev/steam_newsroom/releases/tag/';
export interface PluginRelease { tag: string; version: string; url: string; publishedAt: number }

function versionParts(value: string) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(value);
  if (!match || value.length > 80) return;
  const core = match.slice(1, 4).map(Number);
  const pre = match[4]?.split('.') ?? [];
  if (!core.every(Number.isSafeInteger) || pre.some(part => /^\d+$/.test(part) && (part.length > 1 && part[0] === '0' || !Number.isSafeInteger(Number(part))))) return;
  return { core, pre };
}
export function compareVersions(left: string, right: string): number {
  const a = versionParts(left), b = versionParts(right);
  if (!a || !b) throw Error('Unsupported plugin version.');
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return Math.sign(a.core[i] - b.core[i]);
  if (!a.pre.length || !b.pre.length) return Number(!a.pre.length) - Number(!b.pre.length);
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const first = a.pre[i], second = b.pre[i];
    if (first === second) continue;
    if (first === undefined) return -1;
    if (second === undefined) return 1;
    const numericA = /^\d+$/.test(first), numericB = /^\d+$/.test(second);
    if (numericA && numericB) return Math.sign(Number(first) - Number(second));
    if (numericA !== numericB) return numericA ? -1 : 1;
    return first < second ? -1 : 1;
  }
  return 0;
}
export function updateResponse(value: unknown): unknown {
  const data = typeof value === 'string' ? JSON.parse(value) : value;
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') throw Error(data.error.slice(0, 400));
  return data;
}
export function savedRelease(value: unknown, installed = PLUGIN_VERSION): PluginRelease | undefined {
  if (!value || typeof value !== 'object') return;
  const item = value as Partial<PluginRelease>;
  if (typeof item.tag !== 'string' || !item.tag.startsWith('v') || !versionParts(item.tag)
    || typeof item.publishedAt !== 'number' || !Number.isFinite(item.publishedAt) || item.publishedAt <= 0
    || compareVersions(item.tag, installed) <= 0) return;
  return { tag: item.tag, version: item.tag.slice(1), url: RELEASE_ROOT + item.tag, publishedAt: item.publishedAt };
}
export function selectRelease(payload: unknown, installed = PLUGIN_VERSION): PluginRelease | undefined {
  const data = updateResponse(payload);
  if (!Array.isArray(data) || data.length > 100) throw Error('GitHub returned an unsupported release list.');
  let newest: PluginRelease | undefined;
  for (const raw of data) {
    if (!raw || typeof raw !== 'object' || raw.draft !== false || !Array.isArray(raw.assets)) continue;
    const publishedAt = typeof raw.published_at === 'string' ? Date.parse(raw.published_at) : NaN;
    const release = savedRelease({ tag: raw.tag_name, publishedAt }, installed);
    if (!release) continue;
    const bundle = raw.assets.find((asset: Record<string, unknown>) => asset?.name === 'steam-newsroom.star' && asset.state === 'uploaded' && typeof asset.size === 'number' && asset.size > 0 && asset.size <= 16777216);
    const checksum = raw.assets.find((asset: Record<string, unknown>) => asset?.name === 'SHA256SUMS' && asset.state === 'uploaded' && typeof asset.size === 'number' && asset.size > 0 && asset.size <= 16384);
    if (bundle && checksum && (!newest || compareVersions(release.version, newest.version) > 0)) newest = release;
  }
  return newest;
}
