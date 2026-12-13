import { useEffect, useState } from 'react';
import { pluginConfig } from 'millennium';
import { PluginUpdates } from './updates';

function timed<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([request, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error('The plugin update check timed out.')), 25000);
  })]).finally(() => clearTimeout(timer));
}
const updates = new PluginUpdates({
  releases: () => timed(backend.fetch_plugin_releases()),
  // Keep installation locked until the backend responds, including after long downloads.
  install: tag => backend.install_plugin_update(tag),
  read: () => timed(pluginConfig.get<unknown>('plugin-updates:v1')),
  write: value => timed(pluginConfig.set('plugin-updates:v1', JSON.stringify(value))),
});
export function usePluginUpdates() {
  const [, render] = useState(0);
  useEffect(() => {
    const stop = updates.subscribe(() => render(value => value + 1));
    void updates.open();
    const timer = setInterval(() => { void updates.open(); }, 60 * 60 * 1000);
    return () => { stop(); clearInterval(timer); };
  }, []);
  return updates;
}
