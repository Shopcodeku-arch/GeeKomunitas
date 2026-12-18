import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createEmptyTrafficState,
  extractClientIp,
  inferCountryFromTimezone,
  isPrivateIp,
  normalizeCountryCode,
  recordTrafficHit,
  summarizeTraffic,
} from './lib/traffic.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  }
} catch (_) {}

const app = express();
app.set('trust proxy', true);
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '128kb' }));

const safeRbxUrl = (u) => typeof u === 'string' && /^https:\/\/([a-z0-9-]+\.)?rbxcdn\.com\//i.test(u) ? u : '';

/* ---- Traffic & Country Store ---- */
const TRAFFIC_DIR = path.join(__dirname, 'data');
const TRAFFIC_FILE = path.join(TRAFFIC_DIR, 'traffic.json');

function loadTrafficState() {
  try {
    if (fs.existsSync(TRAFFIC_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TRAFFIC_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (_) {}
  return createEmptyTrafficState();
}

let trafficState = loadTrafficState();
let trafficFlushTimer = null;

function flushTrafficDisk() {
  trafficFlushTimer = null;
  try {
    fs.mkdirSync(TRAFFIC_DIR, { recursive: true });
    const tmp = TRAFFIC_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(trafficState));
    fs.renameSync(tmp, TRAFFIC_FILE);
  } catch (_) {}
}

function scheduleTrafficFlush() {
  if (trafficFlushTimer) return;
  trafficFlushTimer = setTimeout(flushTrafficDisk, 500);
}

const geoIpCache = new Map();
const GEO_TTL_MS = 12 * 60 * 60 * 1000;

async function lookupGeoIp(ip) {
  const cached = geoIpCache.get(ip);
  if (cached && Date.now() - cached.ts < GEO_TTL_MS) return cached.cc;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2200);
  try {
    const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`, { signal: ctrl.signal });
    if (!r.ok) return '';
    const j = await r.json();
    const cc = j && j.success ? normalizeCountryCode(j.country_code) : '';
    if (cc) geoIpCache.set(ip, { cc, ts: Date.now() });
    if (geoIpCache.size > 2000) {
      const firstKey = geoIpCache.keys().next().value;
      if (firstKey) geoIpCache.delete(firstKey);
    }
    return cc;
  } catch (_) {
    return '';
  } finally {
    clearTimeout(t);
  }
}

async function resolveVisitorCountry(req, body = {}) {
  const hdrs = req.headers || {};
  const headerKeys = ['cf-ipcountry', 'x-appengine-country', 'x-vercel-ip-country', 'x-country-code', 'fly-client-country'];
  for (const k of headerKeys) {
    const cc = normalizeCountryCode(hdrs[k]);
    if (cc && cc !== 'LOCAL') return cc;
  }
  const ip = extractClientIp(hdrs, req.socket && req.socket.remoteAddress);
  if (ip && !isPrivateIp(ip)) {
    const geo = await lookupGeoIp(ip);
    if (geo) return geo;
  }
  const inferred = inferCountryFromTimezone(body.tz, hdrs['accept-language']);
  if (inferred) return inferred;
  return isPrivateIp(ip) ? 'LOCAL' : 'XX';
}

app.post('/api/traffic/hit', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const ua = String(req.headers['user-agent'] || '');
    const isMob = body.isMobile === true || /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
    const country = await resolveVisitorCountry(req, body);
    trafficState = recordTrafficHit(trafficState, {
      country,
      device: isMob ? 'mobile' : 'desktop',
      visitorId: typeof body.visitorId === 'string' ? body.visitorId : '',
      path: typeof body.path === 'string' ? body.path : '/',
    });
    scheduleTrafficFlush();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, country });
  } catch (_) {
    res.json({ ok: false });
  }
});

app.get('/api/traffic', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true, ...summarizeTraffic(trafficState) });
});

app.post('/api/traffic/reset', (_req, res) => {
  trafficState = createEmptyTrafficState();
  flushTrafficDisk();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true });
});

async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function fetchThumbMap(endpoint, ids, size) {
  const map = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    if (!chunk.length) continue;
    try {
      const url = `https://thumbnails.roblox.com/v1/users/${endpoint}?userIds=${chunk.join(',')}&size=${size}&format=Png&isCircular=false`;
      const j = await fetchJson(url);
      if (j && Array.isArray(j.data)) {
        for (const row of j.data) {
          if (row && row.targetId && row.state === 'Completed') {
            const img = safeRbxUrl(row.imageUrl);
            if (img) map.set(Number(row.targetId), img);
          }
        }
      }
    } catch (_) {}
  }
  return map;
}

async function resolveUsersByNames(names) {
  const clean = [...new Set(names.map(s => String(s || '').trim()).filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < clean.length; i += 100) {
    const chunk = clean.slice(i, i + 100);
    try {
      const j = await fetchJson('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: chunk, excludeBannedUsers: false })
      });
      if (j && Array.isArray(j.data)) {
        for (const u of j.data) {
          if (u && u.id) {
            const entry = {
              id: Number(u.id),
              name: String(u.name || '').trim(),
              displayName: String(u.displayName || u.name || '').trim(),
              hasVerifiedBadge: !!u.hasVerifiedBadge
            };
            if (u.requestedUsername) out.set(String(u.requestedUsername).toLowerCase(), entry);
            if (entry.name) out.set(entry.name.toLowerCase(), entry);
          }
        }
      }
    } catch (_) {}
  }
  return out;
}

async function fetchProfilesByIds(ids) {
  const map = new Map();
  const unique = [...new Set(ids.map(Number).filter(n => n > 0))];
  for (let i = 0; i < unique.length; i += 6) {
    const batch = unique.slice(i, i + 6);
    await Promise.all(batch.map(async (id) => {
      try {
        const u = await fetchJson(`https://users.roblox.com/v1/users/${id}`);
        if (u && u.id) {
          map.set(Number(u.id), {
            id: Number(u.id),
            name: String(u.name || '').trim(),
            displayName: String(u.displayName || u.name || '').trim(),
            hasVerifiedBadge: !!u.hasVerifiedBadge
          });
        }
      } catch (_) {}
    }));
  }
  return map;
}

app.get('/api/roblox-search', async (req, res) => {
  const q = String(req.query.username || '').trim().replace(/^@+/, '').slice(0, 60);
  if (!q) return res.status(400).json({ success: false, data: [] });
  try {
    const [exactMap, searchRes] = await Promise.all([
      resolveUsersByNames([q]),
      fetchJson(`https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(q)}&limit=10`).catch(() => null)
    ]);
    const list = [];
    const seen = new Set();
    const pushUser = (u) => {
      if (!u || !u.id || seen.has(Number(u.id))) return;
      seen.add(Number(u.id));
      list.push({
        id: Number(u.id),
        name: String(u.name || '').trim(),
        displayName: String(u.displayName || u.name || '').trim(),
        hasVerifiedBadge: !!u.hasVerifiedBadge
      });
    };
    pushUser(exactMap.get(q.toLowerCase()));
    if (searchRes && Array.isArray(searchRes.data)) searchRes.data.forEach(pushUser);
    const ids = list.map(u => u.id);
    const [heads, fulls] = await Promise.all([
      fetchThumbMap('avatar-headshot', ids, '150x150'),
      fetchThumbMap('avatar', ids, '420x420')
    ]);
    const data = list.map(u => ({
      id: u.id,
      name: u.name,
      displayName: u.displayName,
      hasVerifiedBadge: u.hasVerifiedBadge,
      avatarHeadshotUrl: heads.get(u.id) || '',
      avatarFullUrl: fulls.get(u.id) || ''
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (e) {
    res.status(502).json({ success: false, data: [] });
  }
});

app.post('/api/roblox-sync', async (req, res) => {
  const raw = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 120) : [];
  if (!raw.length) return res.json({ success: true, items: [] });
  try {
    const needNameLookup = raw.filter(it => !(Number(it.robloxId) > 0) && it.username).map(it => String(it.username).trim());
    const hasIds = raw.map(it => Number(it.robloxId)).filter(n => n > 0);
    const [nameMap, idProfileMap] = await Promise.all([
      needNameLookup.length ? resolveUsersByNames(needNameLookup) : Promise.resolve(new Map()),
      hasIds.length ? fetchProfilesByIds(hasIds) : Promise.resolve(new Map())
    ]);
    const resolved = raw.map(it => {
      const rid = Number(it.robloxId) > 0 ? Number(it.robloxId) : 0;
      const prof = (rid && idProfileMap.get(rid)) || (it.username && nameMap.get(String(it.username).trim().toLowerCase())) || null;
      const finalId = (prof && prof.id) || rid;
      return {
        id: String(it.id || ''),
        robloxId: finalId,
        username: (prof && prof.name) || String(it.username || '').trim(),
        displayName: (prof && prof.displayName) || '',
        verified: prof ? !!prof.hasVerifiedBadge : undefined
      };
    }).filter(x => x.id && x.robloxId > 0);
    const allIds = [...new Set(resolved.map(x => x.robloxId))];
    const [heads, fulls] = await Promise.all([
      fetchThumbMap('avatar-headshot', allIds, '150x150'),
      fetchThumbMap('avatar', allIds, '420x420')
    ]);
    const items = resolved.map(x => ({
      id: x.id,
      robloxId: x.robloxId,
      username: x.username,
      displayName: x.displayName,
      verified: x.verified,
      avatarUrl: heads.get(x.robloxId) || '',
      avatarFullUrl: fulls.get(x.robloxId) || ''
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, items });
  } catch (e) {
    res.status(502).json({ success: false, items: [] });
  }
});

app.get('/api/roblox-profile', async (req, res) => {
  const userId = Number(req.query.userId) || 0;
  if (userId <= 0) return res.status(400).json({ success: false, games: [], favorites: [] });
  try {
    const [uRes, gRes, fRes] = await Promise.all([
      fetchJson(`https://users.roblox.com/v1/users/${userId}`).catch(() => null),
      fetchJson(`https://games.roblox.com/v2/users/${userId}/games?accessFilter=2&limit=10`).catch(() => null),
      fetchJson(`https://games.roblox.com/v2/users/${userId}/favorite/games?accessFilter=2&limit=10`).catch(() => null)
    ]);
    const rawGames = Array.isArray(gRes && gRes.data) ? gRes.data.slice(0, 6) : [];
    const rawFavs = Array.isArray(fRes && fRes.data) ? fRes.data.slice(0, 10) : [];
    const univIds = [...new Set([...rawGames, ...rawFavs].map(g => Number(g && g.id)).filter(n => n > 0))];
    const iconMap = new Map();
    if (univIds.length) {
      try {
        const ic = await fetchJson(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${univIds.join(',')}&size=256x256&format=Png&isCircular=false`);
        if (ic && Array.isArray(ic.data)) {
          for (const row of ic.data) {
            const img = safeRbxUrl(row && row.imageUrl);
            if (row && row.targetId && row.state === 'Completed' && img) {
              iconMap.set(Number(row.targetId), img);
            }
          }
        }
      } catch (_) {}
    }
    const mapGame = (g) => ({
      id: Number(g.id),
      name: String(g.name || '').trim(),
      placeId: Number(g.rootPlace && g.rootPlace.id) || 0,
      visits: Number(g.placeVisits) || 0,
      iconUrl: iconMap.get(Number(g.id)) || ''
    });
    const games = rawGames.map(mapGame).filter(g => g.name);
    const favorites = rawFavs.map(mapGame).filter(g => g.name);
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json({
      success: true,
      description: uRes && typeof uRes.description === 'string' ? uRes.description.trim().slice(0, 220) : '',
      created: uRes && uRes.created ? String(uRes.created) : '',
      games,
      favorites
    });
  } catch (_) {
    res.json({ success: true, description: '', created: '', games: [], favorites: [] });
  }
});

function sendHtmlWithEnv(filePath, res) {
  let html = fs.readFileSync(filePath, 'utf8');
  const apiKey = process.env.FIREBASE_API_KEY || '';
  const inject = `<script>window.__FIREBASE_API_KEY__=${JSON.stringify(apiKey)};</script>`;
  html = html.replace('</head>', `${inject}</head>`);
  res.type('html').send(html);
}

app.get(['/', '/index.html'], (_req, res) => {
  sendHtmlWithEnv(path.join(__dirname, 'index.html'), res);
});

app.get(['/panel/admin', '/panel/admin/', '/panel/admin/index.html'], (_req, res) => {
  sendHtmlWithEnv(path.join(__dirname, 'panel', 'admin', 'index.html'), res);
});

app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));
app.use(express.static(__dirname, { dotfiles: 'ignore', index: false }));

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
