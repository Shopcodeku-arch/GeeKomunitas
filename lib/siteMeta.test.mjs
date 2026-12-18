import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safeSiteUrl,
  isAnnouncementActive,
  isAnnouncementExpired,
  formatRemaining,
  buildTickerSegments,
} from './siteMeta.mjs';

test('announcement active and expiry helpers handle permanent and temporary modes', () => {
  const now = 1_700_000_000_000;
  assert.equal(isAnnouncementActive({ title: 'Perm', type: 'permanent', active: true }, now), true);
  assert.equal(isAnnouncementActive({ title: 'Off', type: 'permanent', active: false }, now), false);
  assert.equal(isAnnouncementActive({ title: 'Temp OK', type: 'temporary', active: true, expiresAt: now + 3600_000 }, now), true);
  assert.equal(isAnnouncementActive({ title: 'Temp Expired', type: 'temporary', active: true, expiresAt: now - 1000 }, now), false);
  assert.equal(isAnnouncementExpired({ type: 'temporary', expiresAt: now - 1000 }, now), true);
  assert.equal(isAnnouncementExpired({ type: 'permanent', expiresAt: now - 1000 }, now), false);
  assert.equal(formatRemaining(now + 90 * 60_000, now), '1 jam 30 mnt lagi');
  assert.equal(formatRemaining(now - 500, now), 'Kadaluarsa');
});

test('safeSiteUrl and buildTickerSegments sanitize and repeat text', () => {
  assert.equal(safeSiteUrl('https://discord.gg/abc'), 'https://discord.gg/abc');
  assert.equal(safeSiteUrl('javascript:alert(1)'), '');
  const seg = buildTickerSegments('MABAR MALAM INI');
  assert.ok(seg.includes('MABAR MALAM INI'));
  assert.ok(seg.length >= 130);
});
