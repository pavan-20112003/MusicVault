import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import express from 'express';
import type {
  AudioFormat,
  AudioSourceOption,
  DownloadJob,
  PlatformId,
  Playlist,
  QualityTier,
  Track,
} from '../../src/types/music';
import { isLosslessFormat, resolveEffectiveFormat } from '../../src/utils/audioQuality';
import { sanitizeFilename, validatePlaylistUrl } from '../../src/utils/urlParser';
import { getProviderInfos } from '../config/providers';
import { createRateLimiter } from '../middleware/rateLimit';
import { searchAllAuthorizedSources } from '../providers/audioSourceProviders';
import {
  importManualPlaylist,
  importPlaylistFromUrl,
  importPublicDomainShowcasePlaylist,
  ProviderError,
} from '../providers/playlistProviders';
import {
  checkFfmpegAvailable,
  ensureVaultTrackFile,
  getMimeTypeForFormat,
  PUBLIC_DOMAIN_VAULT_TRACKS,
  streamLocalFileWithRange,
  transcodeStreamToResponse,
} from '../services/audioProcessor';
import { safeFetch, sanitizeHeaderValue, validateSafeExternalUrl } from '../utils/security';

export const apiRouter = express.Router();

const playlistStore = new Map<string, Playlist>();
const trackStore = new Map<string, Track>();
const downloadStore = new Map<string, DownloadJob>();

function indexPlaylist(playlist: Playlist): void {
  playlistStore.set(playlist.id, playlist);
  for (const trk of playlist.tracks) {
    trackStore.set(trk.id, trk);
  }
}

const standardLimiter = createRateLimiter({ windowMs: 60_000, max: 120, label: 'api' });
const streamLimiter = createRateLimiter({ windowMs: 60_000, max: 45, label: 'stream' });

apiRouter.use(standardLimiter);

apiRouter.get('/health', async (_req, res) => {
  const ffmpegReady = await checkFfmpegAvailable();
  const providers = getProviderInfos();
  res.json({
    status: 'ok',
    ffmpegAvailable: ffmpegReady,
    availableOpenCatalogs: providers
      .filter((p) => p.availability === 'available')
      .map((p) => p.id),
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get('/providers', (_req, res) => {
  res.json({ providers: getProviderInfos() });
});

apiRouter.post('/playlists/validate', (req, res) => {
  const { url, overrideProvider } = (req.body ?? {}) as {
    url?: string;
    overrideProvider?: PlatformId | null;
  };

  if (typeof url !== 'string' || !url.trim()) {
    res.status(400).json({
      valid: false,
      provider: null,
      playlistId: null,
      authRequired: false,
      providerConfigured: false,
      errorCode: 'MISSING_URL',
      message: 'Please provide a playlist URL to validate.',
    });
    return;
  }

  const parsed = validatePlaylistUrl(url, overrideProvider);
  const providerInfo = parsed.provider
    ? getProviderInfos().find((p) => p.id === parsed.provider)
    : undefined;

  res.json({
    valid: parsed.valid,
    provider: parsed.provider,
    playlistId: parsed.externalId,
    normalizedUrl: parsed.normalizedUrl ?? undefined,
    tracksAccessiblePublicly: providerInfo?.availability === 'available',
    errorCode: parsed.valid ? undefined : 'INVALID_URL',
    message: parsed.valid
      ? providerInfo?.availability === 'available'
        ? `Detected ${providerInfo.name} public audio collection (${parsed.externalId}).`
        : `Detected ${providerInfo?.name ?? parsed.provider} URL. Public tracklist access is restricted; public metadata + manual/CSV/JSON import is ready.`
      : parsed.reason || 'Invalid playlist URL.',
  });
});

apiRouter.post('/playlists/import', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      mode?: 'url' | 'manual' | 'public_domain_vault';
      url?: string;
      overrideProvider?: PlatformId | null;
      title?: string;
      owner?: string;
      rawTracklist?: string;
      sourcePlatform?: PlatformId;
      sourceUrl?: string;
      artworkUrl?: string;
      collectionId?: string;
      autoDeduplicate?: boolean;
      autoMatch?: boolean;
    };

    if (body.mode === 'manual' || (body.rawTracklist && !body.url)) {
      const playlist = await importManualPlaylist({
        title: typeof body.title === 'string' ? body.title : 'Manual Imported Playlist',
        owner: typeof body.owner === 'string' ? body.owner : 'Local User',
        rawTracklist: typeof body.rawTracklist === 'string' ? body.rawTracklist : '',
        sourcePlatform: body.sourcePlatform,
        sourceUrl: body.sourceUrl,
        artworkUrl: body.artworkUrl,
        autoDeduplicate: Boolean(body.autoDeduplicate),
        autoMatch: body.autoMatch !== false,
      });
      indexPlaylist(playlist);
      res.json({ playlist });
      return;
    }

    if (body.mode === 'public_domain_vault') {
      const playlist = await importPublicDomainShowcasePlaylist(body.collectionId);
      indexPlaylist(playlist);
      res.json({ playlist });
      return;
    }

    if (typeof body.url !== 'string' || !body.url.trim()) {
      res.status(400).json({
        error: 'MISSING_URL',
        message: 'Please enter a playlist URL or use Manual / CSV / JSON Import.',
      });
      return;
    }

    const result = await importPlaylistFromUrl({
      url: body.url,
      overrideProvider: body.overrideProvider,
    });

    if (result.notice) {
      res.json({ notice: result.notice });
      return;
    }

    if (result.playlist) {
      indexPlaylist(result.playlist);
      res.json({ playlist: result.playlist });
      return;
    }

    res.status(422).json({ error: 'IMPORT_FAILED', message: 'No playlist data returned.' });
  } catch (err) {
    if (err instanceof ProviderError) {
      res.status(err.status).json({
        error: err.code,
        provider: err.provider,
        message: err.message,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Playlist import failed.';
    res.status(500).json({ error: 'IMPORT_FAILED', message: msg });
  }
});

apiRouter.get('/playlists/:id', (req, res) => {
  const playlist = playlistStore.get(req.params.id);
  if (!playlist) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Playlist not found in active server session.' });
    return;
  }
  res.json({ playlist });
});

apiRouter.get('/playlists/:id/tracks', (req, res) => {
  const playlist = playlistStore.get(req.params.id);
  if (!playlist) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Playlist not found in active server session.' });
    return;
  }
  res.json({ tracks: playlist.tracks });
});

apiRouter.post('/tracks/search', async (req, res) => {
  try {
    const { query, title, artist, album, durationSec, includeExternal } = (req.body ?? {}) as {
      query?: string;
      title?: string;
      artist?: string;
      album?: string;
      durationSec?: number | null;
      includeExternal?: boolean;
    };

    const searchTitle = (title || query || '').trim();
    if (!searchTitle) {
      res.status(400).json({ error: 'MISSING_QUERY', message: 'Provide a track title or search query.' });
      return;
    }

    const sources = await searchAllAuthorizedSources({
      title: searchTitle,
      artist: (artist || '').trim(),
      album: (album || '').trim(),
      durationSec: typeof durationSec === 'number' ? durationSec : null,
      includeExternal: includeExternal !== false,
    });

    res.json({ sources });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Track search failed.';
    res.status(500).json({ error: 'SEARCH_FAILED', message: msg });
  }
});

apiRouter.post('/tracks/match', async (req, res) => {
  try {
    const { tracks, includeExternal } = (req.body ?? {}) as {
      tracks?: Array<{
        id: string;
        title: string;
        artist: string;
        album?: string;
        durationSec?: number | null;
      }>;
      includeExternal?: boolean;
    };

    if (!Array.isArray(tracks) || tracks.length === 0) {
      res.status(400).json({ error: 'MISSING_TRACKS', message: 'Provide an array of tracks to match.' });
      return;
    }

    const bounded = tracks.slice(0, 40);
    const results = await Promise.all(
      bounded.map(async (trk) => {
        const sources = await searchAllAuthorizedSources({
          title: trk.title,
          artist: trk.artist,
          album: trk.album,
          durationSec: trk.durationSec,
          includeExternal: includeExternal !== false,
        });
        const best = sources[0];
        return {
          trackId: trk.id,
          matchStatus: best ? best.confidenceLevel : ('none' as const),
          matchConfidenceScore: best ? best.confidenceScore : 0,
          matchedSources: sources,
          selectedSourceId: best && best.confidenceScore >= 75 ? best.id : undefined,
        };
      })
    );

    res.json({ matches: results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Batch track matching failed.';
    res.status(500).json({ error: 'MATCH_FAILED', message: msg });
  }
});

apiRouter.get('/tracks/:id/sources', (req, res) => {
  const track = trackStore.get(req.params.id);
  if (!track) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Track not found in active server session.' });
    return;
  }
  res.json({ sources: track.matchedSources });
});

apiRouter.post('/downloads', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      trackId?: string;
      playlistId?: string;
      playlistTitle?: string;
      trackNumber?: number;
      title?: string;
      artist?: string;
      album?: string;
      artworkUrl?: string;
      source?: AudioSourceOption;
      targetFormat?: AudioFormat;
      targetQuality?: QualityTier;
    };

    const source = body.source;
    if (!source || !source.downloadPermission || !source.downloadUrl) {
      res.status(403).json({
        error: 'DOWNLOAD_NOT_PERMITTED',
        message: 'No verified authorized download source was provided for this track.',
      });
      return;
    }

    // Validate URL safety unless it is our internal vault audio route
    if (!source.downloadUrl.startsWith('/api/vault-audio/')) {
      try {
        validateSafeExternalUrl(source.downloadUrl);
      } catch (err) {
        res.status(400).json({
          error: 'UNSAFE_DOWNLOAD_URL',
          message: err instanceof Error ? err.message : 'Download URL blocked by security policy.',
        });
        return;
      }
    }

    const requestedFormat: AudioFormat = body.targetFormat ?? 'original';
    const requestedQuality: QualityTier = body.targetQuality ?? 'high';

    if (requestedFormat !== 'original' && isLosslessFormat(requestedFormat) && !source.isLossless) {
      res.status(400).json({
        error: 'INVALID_QUALITY_CONVERSION',
        message: `Cannot convert lossy ${source.sourceFormat.toUpperCase()} into lossless ${requestedFormat.toUpperCase()}.`,
      });
      return;
    }

    const resolved = resolveEffectiveFormat(
      requestedFormat,
      source.sourceFormat,
      source.isLossless,
      source.bitrateKbps,
      requestedQuality
    );

    const effectiveExt =
      resolved.format === 'original' ? source.sourceFormat : resolved.format;
    const trackNumPrefix = String(body.trackNumber || 1).padStart(2, '0');
    const cleanTitle = sanitizeFilename(`${trackNumPrefix} - ${body.artist || source.artist} - ${body.title || source.title}`);
    const filename = `${cleanTitle}.${effectiveExt}`;

    const job: DownloadJob = {
      id: `dl_${crypto.randomUUID().slice(0, 10)}`,
      trackId: body.trackId || source.id,
      playlistId: body.playlistId,
      playlistTitle: body.playlistTitle,
      trackNumber: body.trackNumber || 1,
      title: body.title || source.title,
      artist: body.artist || source.artist,
      album: body.album || source.album,
      artworkUrl: body.artworkUrl || source.artworkUrl,
      sourceProviderId: source.providerId,
      sourceProviderName: source.providerName,
      sourceUrl: source.downloadUrl,
      sourceFormat: source.sourceFormat,
      sourceIsLossless: source.isLossless,
      sourceBitrateKbps: source.bitrateKbps,
      targetFormat: resolved.format,
      targetQuality: requestedQuality,
      isTranscoded: resolved.isTranscoded,
      conversionSummary: resolved.explanation,
      filename,
      license: source.license,
      status: 'pending',
      progressPct: 0,
      bytesLoaded: 0,
      bytesTotal: resolved.isTranscoded ? null : source.fileSizeBytes,
      speedBytesPerSec: 0,
      canResume: !resolved.isTranscoded,
      createdAt: new Date().toISOString(),
    };

    downloadStore.set(job.id, job);
    res.status(201).json({
      download: job,
      streamUrl: `/api/downloads/${job.id}/stream`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create download job.';
    res.status(500).json({ error: 'DOWNLOAD_INIT_FAILED', message: msg });
  }
});

apiRouter.get('/downloads', (_req, res) => {
  res.json({ downloads: Array.from(downloadStore.values()) });
});

apiRouter.get('/downloads/:id', (req, res) => {
  const job = downloadStore.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Download job not found.' });
    return;
  }
  res.json({ download: job });
});

apiRouter.delete('/downloads/:id', (req, res) => {
  const existed = downloadStore.delete(req.params.id);
  if (!existed) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Download job not found.' });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});

apiRouter.get('/downloads/:id/stream', streamLimiter, async (req, res) => {
  const job = downloadStore.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'NOT_FOUND', message: 'Download job not found.' });
    return;
  }

  try {
    const isVault = job.sourceUrl.startsWith('/api/vault-audio/');
    let inputPathOrUrl = job.sourceUrl;

    if (isVault) {
      const key = job.sourceUrl.replace('/api/vault-audio/', '').trim();
      const spec = PUBLIC_DOMAIN_VAULT_TRACKS.find((t) => t.key === key);
      if (!spec) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'Vault audio master not found.' });
        return;
      }
      const probed = await ensureVaultTrackFile(spec);
      inputPathOrUrl = probed.filePath;

      if (!job.isTranscoded || job.targetFormat === 'original') {
        streamLocalFileWithRange(
          req,
          res,
          probed.filePath,
          getMimeTypeForFormat(job.sourceFormat),
          job.filename
        );
        return;
      }
    } else {
      validateSafeExternalUrl(job.sourceUrl);
    }

    if (job.isTranscoded && job.targetFormat !== 'original') {
      const ffmpegOk = await checkFfmpegAvailable();
      if (!ffmpegOk) {
        res.status(503).json({
          error: 'TRANSCODER_UNAVAILABLE',
          message: 'FFmpeg is unavailable on the server for format conversion.',
        });
        return;
      }
      await transcodeStreamToResponse({
        inputPathOrUrl,
        sourceFormat: job.sourceFormat,
        sourceIsLossless: job.sourceIsLossless,
        targetFormat: job.targetFormat,
        qualityTier: job.targetQuality,
        metadata: {
          title: job.title,
          artist: job.artist,
          album: job.album,
        },
        filename: job.filename,
        res,
      });
      return;
    }

    // Stream external authorized source directly with Range forwarding for pause/resume
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string') {
      headers.Range = req.headers.range;
    }

    const upstream = await safeFetch(job.sourceUrl, { headers });
    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).json({
        error: 'UPSTREAM_DOWNLOAD_FAILED',
        message: `Authorized audio host returned HTTP ${upstream.status}.`,
      });
      return;
    }

    res.status(upstream.status);
    const contentType = upstream.headers.get('content-type') || getMimeTypeForFormat(job.sourceFormat);
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');

    res.setHeader('Content-Type', contentType);
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (contentRange) res.setHeader('Content-Range', contentRange);
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeHeaderValue(job.filename)}"`
    );

    if (!upstream.body) {
      res.end();
      return;
    }

    Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        error: 'STREAM_ERROR',
        message: err instanceof Error ? err.message : 'Failed to stream authorized audio.',
      });
    }
  }
});

apiRouter.get('/vault-audio/:key', streamLimiter, async (req, res) => {
  try {
    const spec = PUBLIC_DOMAIN_VAULT_TRACKS.find((t) => t.key === req.params.key);
    if (!spec) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Public domain vault track not found.' });
      return;
    }
    const probed = await ensureVaultTrackFile(spec);
    const mime = getMimeTypeForFormat(spec.masterFormat);
    streamLocalFileWithRange(req, res, probed.filePath, mime);
  } catch (err) {
    res.status(500).json({
      error: 'AUDIO_SYNTHESIS_ERROR',
      message: err instanceof Error ? err.message : 'Failed to prepare audio file.',
    });
  }
});
