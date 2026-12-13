import { DialogButton, Navigation } from 'millennium';
import type { PluginUpdates } from '../updates/updates';
import { PLUGIN_VERSION } from '../updates/releases';

export function PluginUpdateNotice({ updates }: { updates: PluginUpdates }) {
  const release = updates.available;
  if (!release && !updates.error && !updates.message && !updates.checking) return null;
  return <section className="nr-update-notice" aria-label="Plugin update">
    <div>
      <strong role="status">{updates.installed ? 'Update installed — restart Steam to apply.'
        : updates.installing ? 'Downloading and verifying the plugin update…'
          : updates.checking ? 'Checking for plugin updates…'
            : release ? `Steam Newsroom ${release.version} is available` : updates.message}</strong>
      {release && !updates.installed && <p>Installed version {PLUGIN_VERSION}. Restart Steam after installation.</p>}
      {updates.error && <p className="nr-update-error" role="alert">{updates.error}</p>}
    </div>
    <div className="nr-update-actions">
      {release && !updates.installed && <DialogButton className="nr-btn nr-primary" onClick={() => { void updates.install(); }} disabled={updates.installing || updates.checking}>
        {updates.installing ? 'Updating…' : 'Update plugin'}
      </DialogButton>}
      {release && <DialogButton className="nr-btn" onClick={() => Navigation.NavigateToExternalWeb(release.url)}>View release</DialogButton>}
      {!updates.installed && <DialogButton className="nr-link" onClick={updates.dismiss} disabled={updates.installing || updates.checking}>Dismiss</DialogButton>}
    </div>
  </section>;
}
