import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeAvatarGames, isDevRole } from './robloxFavorites.mjs';

test('isDevRole distinguishes developer roles from player favorites', () => {
  assert.equal(isDevRole('Developer'), true);
  assert.equal(isDevRole('Owner / Founder'), true);
  assert.equal(isDevRole('Favorite Game'), false);
  assert.equal(isDevRole('Sering Dimainkan'), false);
});

test('mergeAvatarGames merges admin custom games with auto Roblox favorites and respects hiddenFavIds', () => {
  const res = mergeAvatarGames({
    adminGames: [
      { id: 'c1', name: 'Blox Fruits', role: 'Favorite Game', placeId: 2753915549 },
      { id: 'c2', name: 'ARMY Hangout', role: 'Developer' },
    ],
    remoteFavs: [
      { id: 994732206, name: 'Blox Fruits', placeId: 2753915549, visits: 1000, iconUrl: 'https://tr.rbxcdn.com/bf.png' },
      { id: 111, name: 'Brookhaven RP', placeId: 4924922222, visits: 5000, iconUrl: 'https://tr.rbxcdn.com/bh.png' },
      { id: 222, name: 'Hidden Obby', placeId: 777, visits: 200, iconUrl: 'https://tr.rbxcdn.com/ho.png' },
    ],
    remoteDevGames: [
      { id: 333, name: 'Studio Test', placeId: 888, visits: 40, iconUrl: 'https://tr.rbxcdn.com/st.png' },
    ],
    hideAutoFavs: false,
    hiddenFavIds: ['222'],
  });

  assert.equal(res.visibleFavs.length, 2);
  assert.equal(res.visibleFavs[0].name, 'Blox Fruits');
  assert.equal(res.visibleFavs[0].source, 'admin');
  assert.equal(res.visibleFavs[1].name, 'Brookhaven RP');
  assert.equal(res.visibleFavs[1].source, 'auto');

  assert.equal(res.visibleDevGames.length, 2);
  assert.equal(res.visibleDevGames[0].name, 'ARMY Hangout');
  assert.equal(res.visibleDevGames[1].name, 'Studio Test');

  assert.equal(res.autoFavsAdminView.find((g) => g.id === '222').hidden, true);
  assert.equal(res.autoFavsAdminView.find((g) => g.id === '111').hidden, false);
});

test('mergeAvatarGames hides all auto favorites when hideAutoFavs is true', () => {
  const res = mergeAvatarGames({
    adminGames: [{ id: 'c1', name: 'Doors', role: 'Sering Dimainkan' }],
    remoteFavs: [{ id: 111, name: 'Brookhaven RP', placeId: 4924922222 }],
    hideAutoFavs: true,
    hiddenFavIds: [],
  });
  assert.equal(res.visibleFavs.length, 1);
  assert.equal(res.visibleFavs[0].name, 'Doors');
});

test('mergeAvatarGames strips [ Content Deleted ] placeholder titles', () => {
  const res = mergeAvatarGames({
    remoteFavs: [
      { id: 1, name: '[ Content Deleted ]', placeId: 10 },
      { id: 2, name: 'Natural Disaster Survival', placeId: 189707 },
    ],
    remoteDevGames: [
      { id: 3, name: '[ Content Deleted ]', placeId: 20 },
    ],
  });
  assert.equal(res.visibleFavs.length, 1);
  assert.equal(res.visibleFavs[0].name, 'Natural Disaster Survival');
  assert.equal(res.visibleDevGames.length, 0);
});
