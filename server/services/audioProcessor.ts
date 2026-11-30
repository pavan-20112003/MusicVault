import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import type { AudioFormat, QualityTier } from '../../src/types/music';
import { isLosslessFormat } from '../../src/utils/audioQuality';
import { sanitizeFilename } from '../../src/utils/urlParser';
import { sanitizeHeaderValue } from '../utils/security';

const execFileAsync = promisify(execFile);

export const VAULT_AUDIO_DIR = path.resolve('/tmp/musicvault_audio');

export interface VaultTrackSpec {
  key: string;
  title: string;
  artist: string;
  album: string;
  releaseYear: number;
  durationSec: number;
  masterFormat: 'flac' | 'wav';
  artworkUrl: string;
  frequencies: [number, number, number];
  tempoModHz: number;
}

export const PUBLIC_DOMAIN_VAULT_TRACKS: VaultTrackSpec[] = [
  {
    key: 'nocturne-in-violet',
    title: 'Nocturne in Violet',
    artist: 'Clara Vance Ensemble',
    album: 'Midnight Acoustic Studies',
    releaseYear: 2025,
    durationSec: 18,
    masterFormat: 'flac',
    artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
    frequencies: [220, 277.18, 329.63], // A3 major triad
    tempoModHz: 0.25,
  },
  {
    key: 'solstice-horizon',
    title: 'Solstice Horizon',
    artist: 'Lumina String Quartet',
    album: 'Open Conservatory Sessions',
    releaseYear: 2024,
    durationSec: 16,
    masterFormat: 'wav',
    artworkUrl: '/src/assets/images/cover_classical_session_1796038734745.jpg',
    frequencies: [196, 246.94, 293.66], // G3 major triad
    tempoModHz: 0.35,
  },
  {
    key: 'cobalt-harmonic',
    title: 'Cobalt Harmonic',
    artist: 'Kieran Holt',
    album: 'Analog Tape Oscillations',
    releaseYear: 2025,
    durationSec: 20,
    masterFormat: 'flac',
    artworkUrl: '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
    frequencies: [174.61, 220, 261.63], // F3 major triad
    tempoModHz: 0.4,
  },
  {
    key: 'velvet-resonance',
    title: 'Velvet Resonance',
    artist: 'Clara Vance Ensemble',
    album: 'Midnight Acoustic Studies',
    releaseYear: 2025,
    durationSec: 15,
    masterFormat: 'flac',
    artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
    frequencies: [261.63, 329.63, 392.0], // C4 major triad
    tempoModHz: 0.3,
  },
  {
    key: 'obsidian-prelude',
    title: 'Obsidian Prelude',
    artist: 'Soren Lindqvist',
    album: 'Chamber Hall Transcriptions',
    releaseYear: 2023,
    durationSec: 17,
    masterFormat: 'wav',
    artworkUrl: '/src/assets/images/cover_classical_session_1796038734745.jpg',
    frequencies: [146.83, 174.61, 220.0], // D3 minor triad
    tempoModHz: 0.2,
  },
  {
    key: 'drift-telemetry',
    title: 'Drift Telemetry',
    artist: 'Kieran Holt',
    album: 'Analog Tape Oscillations',
    releaseYear: 2025,
    durationSec: 19,
    masterFormat: 'flac',
    artworkUrl: '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
    frequencies: [246.94, 293.66, 369.99], // B3 minor triad
    tempoModHz: 0.45,
  },
];

export interface ProbedAudioInfo {
  filePath: string;
  fileSizeBytes: number;
  bitrateKbps: number;
  sampleRateHz: number;
  durationSec: number;
  codec: string;
}

let ffmpegAvailableCache: boolean | null = null;

export async function checkFfmpegAvailable(): Promise<boolean> {
  if (ffmpegAvailableCache !== null) return ffmpegAvailableCache;
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 3000 });
    ffmpegAvailableCache = true;
  } catch {
    ffmpegAvailableCache = false;
  }
  return ffmpegAvailableCache;
}

export async function ensureVaultTrackFile(spec: VaultTrackSpec): Promise<ProbedAudioInfo> {
  fs.mkdirSync(VAULT_AUDIO_DIR, { recursive: true });
  const ext = spec.masterFormat;
  const safeKey = sanitizeFilename(spec.key);
  const outPath = path.resolve(VAULT_AUDIO_DIR, `${safeKey}.${ext}`);
  if (!outPath.startsWith(VAULT_AUDIO_DIR + path.sep)) {
    throw new Error('Invalid vault audio path');
  }

  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1024) {
    const [f1, f2, f3] = spec.frequencies;
    const mod = spec.tempoModHz;
    // Soft harmonic ambient chord expression with fade-in/out
    const expr = `0.18*sin(2*PI*${f1}*t)*(0.65+0.35*sin(2*PI*${mod}*t))+0.14*sin(2*PI*${f2}*t)+0.12*sin(2*PI*${f3}*t)*(0.65+0.35*cos(2*PI*${mod}*t))`;
    const filter = `afade=t=in:st=0:d=1.2,afade=t=out:st=${Math.max(1, spec.durationSec - 1.8)}:d=1.8`;

    const args = [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `aevalsrc=${expr}:s=44100:d=${spec.durationSec}`,
      '-af',
      filter,
      '-ac',
      '2',
      '-ar',
      '44100',
      '-metadata',
      `title=${spec.title}`,
      '-metadata',
      `artist=${spec.artist}`,
      '-metadata',
      `album=${spec.album}`,
    ];

    if (ext === 'flac') {
      args.push('-c:a', 'flac');
    } else {
      args.push('-c:a', 'pcm_s16le');
    }
    args.push(outPath);

    await execFileAsync('ffmpeg', args, { timeout: 15000 });
  }

  const stat = fs.statSync(outPath);
  let sampleRateHz = 44100;
  let bitrateKbps = ext === 'wav' ? 1411 : 640;
  let durationSec = spec.durationSec;
  let codec = ext === 'flac' ? 'flac' : 'pcm_s16le';

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', outPath],
      { timeout: 5000 }
    );
    const parsed = JSON.parse(stdout);
    const stream = parsed?.streams?.[0];
    const fmt = parsed?.format;
    if (stream?.sample_rate) sampleRateHz = Number(stream.sample_rate) || 44100;
    if (stream?.codec_name) codec = String(stream.codec_name);
    if (fmt?.duration) durationSec = Math.round(Number(fmt.duration)) || spec.durationSec;
    if (fmt?.bit_rate) bitrateKbps = Math.round(Number(fmt.bit_rate) / 1000) || bitrateKbps;
  } catch {
    // Fallback to measured file size bitrate calculation
    bitrateKbps = Math.round((stat.size * 8) / (spec.durationSec * 1000));
  }

  return {
    filePath: outPath,
    fileSizeBytes: stat.size,
    bitrateKbps,
    sampleRateHz,
    durationSec,
    codec,
  };
}

export function streamLocalFileWithRange(
  req: Request,
  res: Response,
  filePath: string,
  mimeType: string,
  downloadFilename?: string
): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mimeType);
  if (downloadFilename) {
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeHeaderValue(downloadFilename)}"`
    );
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (start >= total || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  res.setHeader('Content-Length', String(total));
  fs.createReadStream(filePath).pipe(res);
}

export function getMimeTypeForFormat(format: string): string {
  switch (format.toLowerCase()) {
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'm4a':
      return 'audio/mp4';
    case 'mp3':
    default:
      return 'audio/mpeg';
  }
}

export async function transcodeStreamToResponse(options: {
  inputPathOrUrl: string;
  sourceFormat: Exclude<AudioFormat, 'original'>;
  sourceIsLossless: boolean;
  targetFormat: Exclude<AudioFormat, 'original'>;
  qualityTier: QualityTier;
  metadata: { title: string; artist: string; album: string };
  filename: string;
  res: Response;
}): Promise<void> {
  const {
    inputPathOrUrl,
    sourceIsLossless,
    targetFormat,
    qualityTier,
    metadata,
    filename,
    res,
  } = options;

  if (isLosslessFormat(targetFormat) && !sourceIsLossless) {
    res.status(400).json({
      error: 'INVALID_QUALITY_CONVERSION',
      message: 'Lossy audio cannot be upsampled or converted into a lossless format.',
    });
    return;
  }

  const bitrate =
    qualityTier === 'original_lossless' || qualityTier === 'high'
      ? '320k'
      : qualityTier === 'medium'
        ? '192k'
        : '128k';

  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputPathOrUrl,
    '-vn',
    '-metadata',
    `title=${metadata.title}`,
    '-metadata',
    `artist=${metadata.artist}`,
    '-metadata',
    `album=${metadata.album}`,
  ];

  let outContainer = targetFormat;
  if (targetFormat === 'mp3') {
    args.push('-c:a', 'libmp3lame', '-b:a', bitrate, '-f', 'mp3');
  } else if (targetFormat === 'ogg') {
    args.push('-c:a', 'libvorbis', '-b:a', bitrate, '-f', 'ogg');
  } else if (targetFormat === 'flac') {
    args.push('-c:a', 'flac', '-f', 'flac');
  } else if (targetFormat === 'wav') {
    args.push('-c:a', 'pcm_s16le', '-f', 'wav');
  } else {
    outContainer = 'mp3';
    args.push('-c:a', 'libmp3lame', '-b:a', bitrate, '-f', 'mp3');
  }

  args.push('pipe:1');

  res.setHeader('Content-Type', getMimeTypeForFormat(outContainer));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${sanitizeHeaderValue(filename)}"`
  );

  const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrBuf = '';

  ff.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  ff.stdout.pipe(res);

  res.on('close', () => {
    if (!ff.killed) {
      ff.kill('SIGTERM');
    }
  });

  await new Promise<void>((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0 || res.writableEnded) {
        resolve();
      } else {
        reject(new Error(`FFmpeg transcode exited with code ${code}: ${stderrBuf.slice(0, 200)}`));
      }
    });
  });
}
