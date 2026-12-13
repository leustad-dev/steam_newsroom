import { PLUGIN_VERSION, savedRelease, selectRelease, updateResponse, type PluginRelease } from './releases';

const CHECK_INTERVAL = 24 * 60 * 60 * 1000;
interface UpdateServices {
  releases(): Promise<unknown>;
  install(tag: string): Promise<unknown>;
  read(): Promise<unknown>;
  write(value: unknown): Promise<unknown>;
}
/** Plugin-wide update state survives route changes and stays separate from account/news data. */
export class PluginUpdates {
  release?: PluginRelease;
  checkedAt = 0;
  dismissedTag = '';
  checking = false;
  installing = false;
  installed = false;
  message = '';
  error = '';
  private initialized?: Promise<void>;
  private checkRequest?: Promise<void>;
  private writes: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  constructor(private services: UpdateServices, private clock = Date.now, private version = PLUGIN_VERSION) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit() { this.listeners.forEach(listener => listener()); }
  get available() { return this.release?.tag !== this.dismissedTag ? this.release : undefined; }
  private restore() {
    this.initialized ??= (async () => {
      try {
        const raw = await this.services.read();
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (data?.version !== 1) return;
        if (typeof data.checkedAt === 'number' && Number.isFinite(data.checkedAt) && data.checkedAt > 0 && data.checkedAt <= this.clock()) this.checkedAt = data.checkedAt;
        this.release = savedRelease(data.release, this.version);
        if (typeof data.dismissedTag === 'string' && data.dismissedTag.length <= 80) this.dismissedTag = data.dismissedTag;
      } catch { /* Unavailable preferences must not prevent checking or installing an update. */ }
    })();
    return this.initialized;
  }
  open = () => this.check(false);
  check = async (manual = true): Promise<void> => {
    await this.restore();
    if (this.installing || this.installed) return;
    if (this.checkRequest) return this.checkRequest;
    if (!manual && this.checkedAt && this.clock() - this.checkedAt < CHECK_INTERVAL) { this.emit(); return; }
    this.checkRequest = (async () => {
      this.checking = true; this.error = ''; this.message = ''; this.emit();
      try {
        this.release = selectRelease(await this.services.releases(), this.version);
        this.checkedAt = this.clock();
        if (manual) { this.dismissedTag = ''; this.message = this.release ? '' : 'Steam Newsroom is up to date.'; }
        await this.save();
      } catch (error) {
        this.checkedAt = this.clock();
        if (manual) this.error = error instanceof Error ? error.message : 'Plugin updates could not be checked.';
        await this.save();
      } finally { this.checking = false; this.emit(); }
    })();
    try { await this.checkRequest; } finally { this.checkRequest = undefined; }
  };
  dismiss = () => {
    if (this.installing || this.installed) return;
    this.dismissedTag = this.release?.tag ?? ''; this.message = ''; this.error = '';
    void this.save(); this.emit();
  };
  install = async () => {
    const release = this.available;
    if (!release || this.installing || this.installed || this.checking) return;
    this.installing = true; this.error = ''; this.message = ''; this.emit();
    try {
      const result = updateResponse(await this.services.install(release.tag));
      if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) throw Error('The update installation could not be confirmed.');
      this.installed = true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'The plugin update could not be installed.';
    } finally { this.installing = false; this.emit(); }
  };
  private save() {
    const data = { version: 1, checkedAt: this.checkedAt, dismissedTag: this.dismissedTag, release: this.release };
    this.writes = this.writes.then(async () => {
      try { await this.services.write(data); }
      catch { this.error = 'Plugin update preferences could not be saved.'; this.emit(); }
    });
    return this.writes;
  }
}
