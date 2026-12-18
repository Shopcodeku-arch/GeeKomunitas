export function isDevRole(role) {
  const r = String(role || '').toLowerCase();
  return r.includes('dev') || r.includes('build') || r.includes('script') || r.includes('owner');
}

export function normalizeHiddenIds(arr) {
  if (!Array.isArray(arr)) return new Set();
  return new Set(arr.map((x) => String(x || '').trim()).filter(Boolean));
}

export function mergeAvatarGames({
  adminGames = [],
  remoteFavs = [],
  remoteDevGames = [],
  hideAutoFavs = false,
  hiddenFavIds = [],
} = {}) {
  const cleanAdmin = (Array.isArray(adminGames) ? adminGames : [])
    .filter((g) => g && g.name)
    .map((g) => ({
      id: String(g.id || ''),
      name: String(g.name).trim(),
      role: String(g.role || 'Favorite Game').trim(),
      img: String(g.img || ''),
      placeId: Number(g.placeId) || 0,
      visits: Number(g.visits) || 0,
      source: 'admin',
      createdAt: Number(g.createdAt) || 0,
    }));

  const adminDev = cleanAdmin.filter((g) => isDevRole(g.role));
  const adminFav = cleanAdmin.filter((g) => !isDevRole(g.role));

  const seenFavNames = new Set(adminFav.map((g) => g.name.toLowerCase()));
  const seenFavPlaces = new Set(adminFav.map((g) => g.placeId).filter((n) => n > 0));
  const hiddenSet = normalizeHiddenIds(hiddenFavIds);

  const cleanRemoteFavs = (Array.isArray(remoteFavs) ? remoteFavs : [])
    .filter((g) => g && g.name && String(g.name).trim() !== '[ Content Deleted ]')
    .map((g) => ({
      id: String(g.id || ''),
      name: String(g.name).trim(),
      role: '⭐ Favorit Roblox',
      img: String(g.iconUrl || g.img || ''),
      placeId: Number(g.placeId) || 0,
      visits: Number(g.visits) || 0,
      source: 'auto',
      hidden: hiddenSet.has(String(g.id || '')),
    }));

  const autoVisibleFavs = hideAutoFavs
    ? []
    : cleanRemoteFavs.filter((g) => {
        if (g.hidden) return false;
        if (g.placeId > 0 && seenFavPlaces.has(g.placeId)) return false;
        if (seenFavNames.has(g.name.toLowerCase())) return false;
        return true;
      });

  const cleanRemoteDevs = (Array.isArray(remoteDevGames) ? remoteDevGames : [])
    .filter((g) => g && g.name && String(g.name).trim() !== '[ Content Deleted ]')
    .map((g) => ({
      id: String(g.id || ''),
      name: String(g.name).trim(),
      role: '🛠️ Developer Roblox',
      img: String(g.iconUrl || g.img || ''),
      placeId: Number(g.placeId) || 0,
      visits: Number(g.visits) || 0,
      source: 'auto',
    }));

  return {
    visibleFavs: [...adminFav, ...autoVisibleFavs],
    visibleDevGames: [...adminDev, ...cleanRemoteDevs],
    autoFavsAdminView: cleanRemoteFavs,
  };
}
