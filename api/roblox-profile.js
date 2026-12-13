import { getRobloxProfile } from '../lib/roblox.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, games: [], favoriteGames: [] });
  }
  const q = req.query || {};
  const result = await getRobloxProfile({ userId: q.userId, username: q.username });
  if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl);
  else res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
