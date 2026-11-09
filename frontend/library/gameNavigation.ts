interface SteamNavigation {
  Navigate(path: string): void;
  NavigateToSteamWeb(url: string): void;
}

/** Game-title links stay in the Steam client, including unowned Favorites. */
export function openGameInSteam(navigation: SteamNavigation, appId: string, owned: boolean) {
  if (typeof appId !== 'string' || !/^[1-9]\d{0,9}$/.test(appId) || Number(appId) > 0xffffffff) {
    throw new Error('Invalid game identifier.');
  }
  if (owned) navigation.Navigate(`/library/app/${appId}`);
  else navigation.NavigateToSteamWeb(`https://store.steampowered.com/app/${appId}/`);
}
