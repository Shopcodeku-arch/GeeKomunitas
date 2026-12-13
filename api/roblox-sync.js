import { syncRobloxUsers } from '../lib/roblox.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, items: [] });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  }
  const result = await syncRobloxUsers(body && body.items);
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
