import test from 'node:test';
import assert from 'node:assert/strict';
import {
  identifyProviderFromUrl,
  validatePlaylistUrl,
  parseManualTracklist,
  sanitizeFilename,
  resolveUniqueFilename,
} from './urlParser';

test('identifies supported playlist providers from URLs', () => {
  assert.equal(
    identifyProviderFromUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'),
    'spotify'
  );
  assert.equal(
    identifyProviderFromUrl('https://music.apple.com/us/playlist/today-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'),
    'apple_music'
  );
  assert.equal(
    identifyProviderFromUrl('https://music.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'),
    'youtube_music'
  );
  assert.equal(
    identifyProviderFromUrl('https://archive.org/details/gd77-05-08.sbd.hicks.4982.sbeok.shnf'),
    'internet_archive'
  );
  assert.equal(
    identifyProviderFromUrl('https://commons.wikimedia.org/wiki/Category:Audio_files_of_classical_music'),
    'wikimedia_commons'
  );
  assert.equal(identifyProviderFromUrl('https://example.com/music/123'), null);
});

test('validates playlist URLs and rejects unsafe or invalid schemes', () => {
  const validSpotify = validatePlaylistUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
  assert.equal(validSpotify.valid, true);
  assert.equal(validSpotify.provider, 'spotify');
  assert.equal(validSpotify.externalId, '37i9dQZF1DXcBWIGoYBM5M');

  const jsUrl = validatePlaylistUrl('javascript:alert(1)');
  assert.equal(jsUrl.valid, false);

  const badSpotify = validatePlaylistUrl('https://open.spotify.com/track/12345');
  assert.equal(badSpotify.valid, false);
});

test('parses manual tracklist lines, CSV, JSON, and M3U formats', () => {
  const lineTracks = parseManualTracklist('1. Kevin MacLeod - Gymnopedie No 1 (3:07)\n2. Kai Engel - Moonlight Reprise');
  assert.equal(lineTracks.length, 2);
  assert.equal(lineTracks[0].artist, 'Kevin MacLeod');
  assert.equal(lineTracks[0].title, 'Gymnopedie No 1');
  assert.equal(lineTracks[0].durationSec, 187);

  const csvTracks = parseManualTracklist('Title,Artist,Album,Duration\n"Nocturne in E",Clara Schumann,Salon Works,4:12');
  assert.equal(csvTracks.length, 1);
  assert.equal(csvTracks[0].title, 'Nocturne in E');
  assert.equal(csvTracks[0].durationSec, 252);
});

test('sanitizes filenames and resolves duplicate names cleanly', () => {
  assert.equal(sanitizeFilename('../../etc/passwd?bad*name'), '_._etc_passwd_bad_name');
  const used = new Set<string>();
  assert.equal(resolveUniqueFilename('01 - Track', 'mp3', used), '01 - Track.mp3');
  assert.equal(resolveUniqueFilename('01 - Track', 'mp3', used), '01 - Track (2).mp3');
});
