import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countryFlag,
  countryLabel,
  extractClientIp,
  isPrivateIp,
  inferCountryFromTimezone,
  createEmptyTrafficState,
  recordTrafficHit,
  summarizeTraffic,
} from './traffic.mjs';

test('country helpers and private IP checks work correctly', () => {
  assert.equal(countryFlag('ID'), '🇮🇩');
  assert.equal(countryLabel('ID'), 'Indonesia');
  assert.equal(countryLabel('MY'), 'Malaysia');
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('192.168.1.5'), true);
  assert.equal(isPrivateIp('::ffff:10.0.0.1'.replace('::ffff:', '')), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
  assert.equal(extractClientIp({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, '127.0.0.1'), '203.0.113.9');
  assert.equal(inferCountryFromTimezone('Asia/Jakarta', 'en-US'), 'ID');
  assert.equal(inferCountryFromTimezone('Asia/Singapore', 'en-US'), 'SG');
});

test('recordTrafficHit tracks daily views, unique visitors, countries, devices, and deltaPct', () => {
  const day1 = Date.UTC(2026, 11, 17, 5, 0, 0); // 12:00 WIB on 2026-12-17
  const day2 = Date.UTC(2026, 11, 18, 7, 15, 0); // 14:15 WIB on 2026-12-18

  let s = createEmptyTrafficState();
  s = recordTrafficHit(s, { country: 'ID', device: 'mobile', visitorId: 'v1', path: '/' }, day1);
  s = recordTrafficHit(s, { country: 'ID', device: 'mobile', visitorId: 'v1', path: '/' }, day2);
  s = recordTrafficHit(s, { country: 'MY', device: 'desktop', visitorId: 'v2', path: '/' }, day2);
  s = recordTrafficHit(s, { country: 'ID', device: 'mobile', visitorId: 'v1', path: '/' }, day2);

  const summary = summarizeTraffic(s, day2);
  assert.equal(summary.today.views, 3);
  assert.equal(summary.today.unique, 2);
  assert.equal(summary.yesterday.views, 1);
  assert.equal(summary.yesterday.deltaPct, 200);
  assert.equal(summary.total.views, 4);
  assert.equal(summary.total.unique, 2);
  assert.equal(summary.devices.mobile, 3);
  assert.equal(summary.devices.desktop, 1);
  assert.equal(summary.countries[0].code, 'ID');
  assert.equal(summary.countries[0].count, 3);
  assert.equal(summary.countries[1].code, 'MY');
  assert.equal(summary.hourlyToday[14].views, 3);
  assert.equal(summary.last7Days.length, 7);
});
