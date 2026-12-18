const COUNTRY_NAMES = {
  ID: 'Indonesia',
  MY: 'Malaysia',
  SG: 'Singapura',
  US: 'Amerika Serikat',
  GB: 'Inggris',
  AU: 'Australia',
  JP: 'Jepang',
  KR: 'Korea Selatan',
  PH: 'Filipina',
  TH: 'Thailand',
  VN: 'Vietnam',
  BN: 'Brunei',
  DE: 'Jerman',
  NL: 'Belanda',
  FR: 'Prancis',
  CA: 'Kanada',
  BR: 'Brasil',
  IN: 'India',
  TW: 'Taiwan',
  HK: 'Hong Kong',
  CN: 'Tiongkok',
  SA: 'Arab Saudi',
  AE: 'Uni Emirat Arab',
  RU: 'Rusia',
  TR: 'Turki',
  NZ: 'Selandia Baru',
  LOCAL: 'Lokal / Preview',
  XX: 'Tidak Diketahui',
};

const TZ_TO_COUNTRY = [
  [/^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/i, 'ID'],
  [/^Asia\/(Kuala_Lumpur|Kuching)$/i, 'MY'],
  [/^Asia\/Singapore$/i, 'SG'],
  [/^Asia\/Brunei$/i, 'BN'],
  [/^Asia\/Manila$/i, 'PH'],
  [/^Asia\/Bangkok$/i, 'TH'],
  [/^Asia\/Ho_Chi_Minh$/i, 'VN'],
  [/^Asia\/Tokyo$/i, 'JP'],
  [/^Asia\/Seoul$/i, 'KR'],
  [/^Asia\/Taipei$/i, 'TW'],
  [/^Asia\/Hong_Kong$/i, 'HK'],
  [/^Asia\/Kolkata$/i, 'IN'],
  [/^Asia\/Riyadh$/i, 'SA'],
  [/^Asia\/Dubai$/i, 'AE'],
  [/^Australia\//i, 'AU'],
  [/^Pacific\/Auckland$/i, 'NZ'],
  [/^Europe\/London$/i, 'GB'],
  [/^Europe\/Berlin$/i, 'DE'],
  [/^Europe\/Amsterdam$/i, 'NL'],
  [/^Europe\/Paris$/i, 'FR'],
  [/^America\/(Toronto|Vancouver|Montreal|Edmonton)/i, 'CA'],
  [/^America\/Sao_Paulo$/i, 'BR'],
  [/^America\//i, 'US'],
];

export function normalizeCountryCode(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c || c === 'XX' || c === 'T1' || c === 'ZZ') return '';
  if (c === 'LOCAL') return 'LOCAL';
  return /^[A-Z]{2}$/.test(c) ? c : '';
}

export function countryFlag(code) {
  const c = normalizeCountryCode(code);
  if (!c || c === 'LOCAL') return c === 'LOCAL' ? '🏠' : '🌐';
  const A = 0x1f1e6;
  return String.fromCodePoint(A + c.charCodeAt(0) - 65, A + c.charCodeAt(1) - 65);
}

export function countryLabel(code) {
  const c = normalizeCountryCode(code) || 'XX';
  return COUNTRY_NAMES[c] || c;
}

export function extractClientIp(headers = {}, remoteAddress = '') {
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) {
    h[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  }
  const candidates = [
    h['cf-connecting-ip'],
    h['true-client-ip'],
    typeof h['x-forwarded-for'] === 'string' ? h['x-forwarded-for'].split(',')[0] : '',
    h['x-real-ip'],
    remoteAddress,
  ];
  for (const raw of candidates) {
    let ip = String(raw || '').trim();
    if (!ip) continue;
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    if (ip) return ip;
  }
  return '';
}

export function isPrivateIp(ip) {
  const s = String(ip || '').trim();
  if (!s) return true;
  if (s === '::1' || s === 'localhost' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80:')) return true;
  if (s.startsWith('127.') || s.startsWith('10.') || s.startsWith('192.168.') || s === '0.0.0.0') return true;
  const m = s.match(/^172\.(\d+)\./);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function inferCountryFromTimezone(tz = '', acceptLang = '') {
  const tzStr = String(tz || '').trim();
  for (const [re, cc] of TZ_TO_COUNTRY) {
    if (re.test(tzStr)) return cc;
  }
  const lang = String(acceptLang || '').toLowerCase();
  if (lang.startsWith('id')) return 'ID';
  if (lang.startsWith('ms')) return 'MY';
  if (lang.startsWith('ja')) return 'JP';
  if (lang.startsWith('ko')) return 'KR';
  return '';
}

export function jakartaDateParts(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour === '24' ? '0' : parts.hour) || 0;
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour,
    timeLabel: `${String(hour).padStart(2, '0')}:${parts.minute}`,
  };
}

export function createEmptyTrafficState() {
  return {
    totalViews: 0,
    totalUnique: 0,
    knownVisitors: [],
    days: {},
    countries: {},
    devices: { mobile: 0, desktop: 0 },
    recent: [],
  };
}

export function recordTrafficHit(prevState, hit = {}, nowMs = Date.now()) {
  const state = prevState && typeof prevState === 'object' ? prevState : createEmptyTrafficState();
  if (!state.days || typeof state.days !== 'object') state.days = {};
  if (!state.countries || typeof state.countries !== 'object') state.countries = {};
  if (!state.devices || typeof state.devices !== 'object') state.devices = { mobile: 0, desktop: 0 };
  if (!Array.isArray(state.recent)) state.recent = [];
  if (!Array.isArray(state.knownVisitors)) state.knownVisitors = [];

  const { dateKey, hour, timeLabel } = jakartaDateParts(nowMs);
  const country = normalizeCountryCode(hit.country) || 'XX';
  const device = hit.device === 'mobile' ? 'mobile' : 'desktop';
  const vid = String(hit.visitorId || '').trim().slice(0, 64);
  const pagePath = String(hit.path || '/').trim().slice(0, 80) || '/';

  state.totalViews = (Number(state.totalViews) || 0) + 1;
  state.countries[country] = (Number(state.countries[country]) || 0) + 1;
  state.devices[device] = (Number(state.devices[device]) || 0) + 1;

  if (!state.days[dateKey]) {
    state.days[dateKey] = {
      views: 0,
      unique: 0,
      visitors: [],
      countries: {},
      devices: { mobile: 0, desktop: 0 },
      hourly: Array(24).fill(0),
    };
  }
  const day = state.days[dateKey];
  if (!Array.isArray(day.visitors)) day.visitors = [];
  if (!Array.isArray(day.hourly) || day.hourly.length !== 24) day.hourly = Array(24).fill(0);
  if (!day.countries) day.countries = {};
  if (!day.devices) day.devices = { mobile: 0, desktop: 0 };

  day.views += 1;
  day.hourly[hour] = (Number(day.hourly[hour]) || 0) + 1;
  day.countries[country] = (Number(day.countries[country]) || 0) + 1;
  day.devices[device] = (Number(day.devices[device]) || 0) + 1;

  if (vid) {
    if (!day.visitors.includes(vid)) {
      day.visitors.push(vid);
      if (day.visitors.length > 5000) day.visitors = day.visitors.slice(-5000);
      day.unique = (Number(day.unique) || 0) + 1;
    }
    if (!state.knownVisitors.includes(vid)) {
      state.knownVisitors.push(vid);
      if (state.knownVisitors.length > 10000) state.knownVisitors = state.knownVisitors.slice(-10000);
      state.totalUnique = (Number(state.totalUnique) || 0) + 1;
    }
  } else {
    day.unique = (Number(day.unique) || 0) + 1;
    state.totalUnique = (Number(state.totalUnique) || 0) + 1;
  }

  state.recent.unshift({
    ts: nowMs,
    timeLabel,
    dateKey,
    country,
    countryName: countryLabel(country),
    flag: countryFlag(country),
    device,
    path: pagePath,
  });
  if (state.recent.length > 30) state.recent = state.recent.slice(0, 30);

  const dayKeys = Object.keys(state.days).sort();
  if (dayKeys.length > 35) {
    for (const oldKey of dayKeys.slice(0, dayKeys.length - 35)) {
      delete state.days[oldKey];
    }
  }

  return state;
}

export function summarizeTraffic(state = {}, nowMs = Date.now()) {
  const s = state && typeof state === 'object' ? state : createEmptyTrafficState();
  const daysMap = s.days && typeof s.days === 'object' ? s.days : {};
  const todayKey = jakartaDateParts(nowMs).dateKey;
  const yesterdayKey = jakartaDateParts(nowMs - 86400000).dateKey;

  const todayData = daysMap[todayKey] || { views: 0, unique: 0, hourly: Array(24).fill(0), countries: {} };
  const yestData = daysMap[yesterdayKey] || { views: 0, unique: 0 };

  const todayViews = Number(todayData.views) || 0;
  const yestViews = Number(yestData.views) || 0;
  let deltaPct = 0;
  if (yestViews > 0) deltaPct = Math.round(((todayViews - yestViews) / yestViews) * 100);
  else if (todayViews > 0) deltaPct = 100;

  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const dk = jakartaDateParts(nowMs - i * 86400000).dateKey;
    const d = daysMap[dk] || {};
    last7Days.push({
      date: dk,
      shortDate: dk.slice(5).split('-').reverse().join('/'),
      views: Number(d.views) || 0,
      unique: Number(d.unique) || 0,
    });
  }

  const hourlyToday = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: String(h).padStart(2, '0'),
    views: Number(todayData.hourly && todayData.hourly[h]) || 0,
  }));

  const totalViews = Number(s.totalViews) || 0;
  const countriesObj = s.countries && typeof s.countries === 'object' ? s.countries : {};
  const countryBase = Object.values(countriesObj).reduce((acc, n) => acc + (Number(n) || 0), 0) || 1;
  const countries = Object.entries(countriesObj)
    .map(([code, count]) => ({
      code,
      name: countryLabel(code),
      flag: countryFlag(code),
      count: Number(count) || 0,
      pct: Math.round(((Number(count) || 0) / countryBase) * 100),
      todayCount: Number(todayData.countries && todayData.countries[code]) || 0,
    }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);

  const devices = {
    mobile: Number(s.devices && s.devices.mobile) || 0,
    desktop: Number(s.devices && s.devices.desktop) || 0,
  };

  return {
    today: {
      date: todayKey,
      views: todayViews,
      unique: Number(todayData.unique) || 0,
    },
    yesterday: {
      date: yesterdayKey,
      views: yestViews,
      unique: Number(yestData.unique) || 0,
      deltaPct,
    },
    total: {
      views: totalViews,
      unique: Number(s.totalUnique) || 0,
    },
    last7Days,
    hourlyToday,
    countries,
    devices,
    recent: Array.isArray(s.recent) ? s.recent.slice(0, 15) : [],
  };
}
