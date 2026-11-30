import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTrackMatch, rankAudioSources } from './matching';
import type { AudioSourceOption } from '../types/music';

test('scores exact studio match as exact confidence', () => {
  const result = evaluateTrackMatch(
    { title: 'Moonlight Reprise', artist: 'Kai Engel', album: 'Irsen\'s Tale', durationSec: 182 },
    { title: 'Moonlight Reprise', artist: 'Kai Engel', album: 'Irsen\'s Tale', durationSec: 183 }
  );
  assert.equal(result.level, 'exact');
  assert.ok(result.score >= 90);
});

test('penalizes live or remix candidate when studio original is requested', () => {
  const studioVsLive = evaluateTrackMatch(
    { title: 'Solaris Echo', artist: 'Aether Ensemble', durationSec: 210 },
    { title: 'Solaris Echo (Live at Berlin)', artist: 'Aether Ensemble', durationSec: 210 }
  );
  assert.ok(studioVsLive.score < 75, `Expected < 75, got ${studioVsLive.score}`);
  assert.ok(studioVsLive.notes.some((n) => n.includes('Version mismatch')));
});

test('ranks higher confidence and lossless sources first', () => {
  const baseCandidate: Omit<AudioSourceOption, 'id' | 'sourceFormat' | 'isLossless' | 'bitrateKbps'> = {
    providerId: 'public_domain_vault',
    providerName: 'Open Audio Vault',
    externalId: '1',
    title: 'Cascade Drift',
    artist: 'Lumina Quartet',
    album: 'Nocturnes',
    durationSec: 205,
    codec: 'flac',
    sampleRateHz: 44100,
    fileSizeBytes: 24000000,
    license: 'CC BY 4.0',
    previewPermission: true,
    downloadPermission: true,
    downloadUrl: '/api/vault-audio/1',
    confidenceScore: 0,
    confidenceLevel: 'none',
    matchNotes: [],
  };

  const ranked = rankAudioSources(
    { title: 'Cascade Drift', artist: 'Lumina Quartet', album: 'Nocturnes', durationSec: 205 },
    [
      { ...baseCandidate, id: 'mp3-1', sourceFormat: 'mp3', codec: 'mp3', isLossless: false, bitrateKbps: 320 },
      { ...baseCandidate, id: 'flac-1', sourceFormat: 'flac', codec: 'flac', isLossless: true, bitrateKbps: 920 },
    ]
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'flac-1');
  assert.equal(ranked[0].confidenceLevel, 'exact');
});
