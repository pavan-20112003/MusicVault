import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowedOutputFormats, resolveEffectiveFormat } from './audioQuality';

test('prevents converting lossy MP3 source into fake lossless FLAC or WAV', () => {
  const options = getAllowedOutputFormats('mp3', false, 192, 'original_lossless');
  const flacOpt = options.find((o) => o.format === 'flac');
  const wavOpt = options.find((o) => o.format === 'wav');
  const origOpt = options.find((o) => o.format === 'original');

  assert.equal(flacOpt?.allowed, false);
  assert.equal(wavOpt?.allowed, false);
  assert.equal(origOpt?.allowed, true);
  assert.equal(origOpt?.isLosslessOutput, false);
});

test('allows lossless FLAC to convert to WAV or lossy MP3/OGG', () => {
  const options = getAllowedOutputFormats('flac', true, 980, 'high');
  assert.equal(options.find((o) => o.format === 'flac')?.allowed, true);
  assert.equal(options.find((o) => o.format === 'wav')?.allowed, true);
  assert.equal(options.find((o) => o.format === 'mp3')?.allowed, true);
  assert.equal(options.find((o) => o.format === 'ogg')?.allowed, true);

  const resolved = resolveEffectiveFormat('flac', 'mp3', false, 256, 'high');
  assert.equal(resolved.format, 'original');
});
