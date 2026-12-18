export function safeSiteUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s.slice(0, 300) : '';
}

export function isAnnouncementActive(ann, nowMs = Date.now()) {
  if (!ann || typeof ann !== 'object') return false;
  if (ann.active === false) return false;
  const title = String(ann.title || '').trim();
  const body = String(ann.body || '').trim();
  if (!title && !body) return false;
  if (ann.type === 'temporary') {
    const exp = Number(ann.expiresAt) || 0;
    if (!exp || exp <= nowMs) return false;
  }
  return true;
}

export function isAnnouncementExpired(ann, nowMs = Date.now()) {
  if (!ann || ann.type !== 'temporary') return false;
  const exp = Number(ann.expiresAt) || 0;
  return exp > 0 && exp <= nowMs;
}

export function formatRemaining(expiresAt, nowMs = Date.now()) {
  const diff = Number(expiresAt) - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) return 'Kadaluarsa';
  const mins = Math.ceil(diff / 60000);
  if (mins < 60) return mins <= 1 ? 'Kurang dari 1 menit lagi' : `${mins} menit lagi`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins ? `${hours} jam ${remMins} mnt lagi` : `${hours} jam lagi`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `${days} hari ${remHours} jam lagi` : `${days} hari lagi`;
}

export function buildTickerSegments(text) {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const unit = clean.includes('✦') ? `${clean} ✦ ` : `${clean} ✦ `;
  let out = unit;
  while (out.length < 130) out += unit;
  return out.trim();
}
