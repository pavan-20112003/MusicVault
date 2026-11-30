import type {
  AudioFormat,
  AudioSourceOption,
  DownloadJob,
  MatchConfidenceLevel,
  PlatformId,
  Playlist,
  PlaylistValidationResult,
  ProviderInfo,
  PublicUrlImportNotice,
  QualityTier,
} from '../../types/music';
import { isLosslessFormat, resolveEffectiveFormat } from '../../utils/audioQuality';
import { sanitizeFilename } from '../../utils/urlParser';
import {
  getBrowserProviders,
  importPlaylistInBrowser,
  searchBrowserCatalogs,
  validateUrlInBrowser,
} from './browserCatalogClient';

export class ApiError extends Error {
  code: string;
  status: number;
  provider?: PlatformId;

  constructor(options: {
    message: string;
    code: string;
    status: number;
    provider?: PlatformId;
  }) {
    super(options.message);
    this.code = options.code;
    this.status = options.status;
    this.provider = options.provider;
  }
}

let cachedBackendStatus: {
  checked: boolean;
  backendAvailable: boolean;
  ffmpegAvailable: boolean;
} = {
  checked: false,
  backendAvailable: false,
  ffmpegAvailable: false,
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    throw new ApiError({
      message: (typeof data.message === 'string' && data.message) || `Request failed (${res.status})`,
      code: (typeof data.error === 'string' && data.error) || 'API_ERROR',
      status: res.status,
      provider: typeof data.provider === 'string' ? (data.provider as PlatformId) : undefined,
    });
  }

  return data as T;
}

export async function fetchHealth(): Promise<{
  status: string;
  backendAvailable: boolean;
  ffmpegAvailable: boolean;
}> {
  try {
    const res = await requestJson<{ status: string; ffmpegAvailable: boolean }>('/api/health');
    cachedBackendStatus = {
      checked: true,
      backendAvailable: res.status === 'ok',
      ffmpegAvailable: Boolean(res.ffmpegAvailable),
    };
    return {
      status: res.status,
      backendAvailable: true,
      ffmpegAvailable: Boolean(res.ffmpegAvailable),
    };
  } catch {
    cachedBackendStatus = {
      checked: true,
      backendAvailable: false,
      ffmpegAvailable: false,
    };
    return {
      status: 'static-browser-mode',
      backendAvailable: false,
      ffmpegAvailable: false,
    };
  }
}

async function isBackendAvailable(): Promise<boolean> {
  if (!cachedBackendStatus.checked) {
    await fetchHealth();
  }
  return cachedBackendStatus.backendAvailable;
}

export async function fetchProviders(): Promise<ProviderInfo[]> {
  if (await isBackendAvailable()) {
    try {
      const res = await requestJson<{ providers: ProviderInfo[] }>('/api/providers');
      return res.providers;
    } catch {
      // fall back to static provider catalog
    }
  }
  return getBrowserProviders();
}

export async function validatePlaylistUrlApi(
  url: string,
  overrideProvider?: PlatformId | null
): Promise<PlaylistValidationResult> {
  if (await isBackendAvailable()) {
    try {
      return await requestJson('/api/playlists/validate', {
        method: 'POST',
        body: JSON.stringify({ url, overrideProvider }),
      });
    } catch {
      // fall through
    }
  }
  return validateUrlInBrowser(url, overrideProvider);
}

export async function importPlaylistApi(payload: {
  mode: 'url' | 'manual' | 'public_domain_vault';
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
}): Promise<{ playlist?: Playlist; notice?: PublicUrlImportNotice }> {
  if (await isBackendAvailable()) {
    return requestJson<{ playlist?: Playlist; notice?: PublicUrlImportNotice }>(
      '/api/playlists/import',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }
  return importPlaylistInBrowser(payload);
}

export async function searchAuthorizedTracksApi(params: {
  query?: string;
  title?: string;
  artist?: string;
  album?: string;
  durationSec?: number | null;
  includeExternal?: boolean;
}): Promise<AudioSourceOption[]> {
  if (await isBackendAvailable()) {
    try {
      const res = await requestJson<{ sources: AudioSourceOption[] }>('/api/tracks/search', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      return res.sources;
    } catch {
      // fall back cleanly
    }
  }
  return searchBrowserCatalogs({
    title: (params.title || params.query || '').trim(),
    artist: (params.artist || '').trim(),
    album: params.album,
    durationSec: params.durationSec,
  });
}

export async function matchTracksBatchApi(
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album?: string;
    durationSec?: number | null;
  }>,
  includeExternal = true
): Promise<
  Array<{
    trackId: string;
    matchStatus: MatchConfidenceLevel;
    matchConfidenceScore: number;
    matchedSources: AudioSourceOption[];
    selectedSourceId?: string;
  }>
> {
  if (await isBackendAvailable()) {
    try {
      const res = await requestJson<{
        matches: Array<{
          trackId: string;
          matchStatus: MatchConfidenceLevel;
          matchConfidenceScore: number;
          matchedSources: AudioSourceOption[];
          selectedSourceId?: string;
        }>;
      }>('/api/tracks/match', {
        method: 'POST',
        body: JSON.stringify({ tracks, includeExternal }),
      });
      return res.matches;
    } catch {
      // fall back cleanly
    }
  }

  return Promise.all(
    tracks.map(async (trk) => {
      const sources = await searchBrowserCatalogs({
        title: trk.title,
        artist: trk.artist,
        album: trk.album,
        durationSec: trk.durationSec,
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
}

export async function createDownloadJobApi(payload: {
  trackId: string;
  playlistId?: string;
  playlistTitle?: string;
  trackNumber: number;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  source: AudioSourceOption;
  targetFormat: AudioFormat;
  targetQuality: QualityTier;
}): Promise<{ download: DownloadJob; streamUrl: string }> {
  if (await isBackendAvailable()) {
    return requestJson('/api/downloads', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Static browser mode: direct download without backend proxy (original format only)
  const { source } = payload;
  if (!source.downloadPermission || !source.downloadUrl) {
    throw new Error('Download is not permitted for this track.');
  }
  if (
    payload.targetFormat !== 'original' &&
    isLosslessFormat(payload.targetFormat) &&
    !source.isLossless
  ) {
    throw new Error('Lossy audio cannot be converted to lossless format.');
  }

  const resolved = resolveEffectiveFormat(
    'original',
    source.sourceFormat,
    source.isLossless,
    source.bitrateKbps,
    payload.targetQuality
  );
  const trackNumPrefix = String(payload.trackNumber || 1).padStart(2, '0');
  const filename = `${sanitizeFilename(`${trackNumPrefix} - ${payload.artist} - ${payload.title}`)}.${source.sourceFormat}`;

  const job: DownloadJob = {
    id: `dl_${crypto.randomUUID().slice(0, 10)}`,
    trackId: payload.trackId,
    playlistId: payload.playlistId,
    playlistTitle: payload.playlistTitle,
    trackNumber: payload.trackNumber,
    title: payload.title,
    artist: payload.artist,
    album: payload.album,
    artworkUrl: payload.artworkUrl || source.artworkUrl,
    sourceProviderId: source.providerId,
    sourceProviderName: source.providerName,
    sourceUrl: source.downloadUrl,
    sourceFormat: source.sourceFormat,
    sourceIsLossless: source.isLossless,
    sourceBitrateKbps: source.bitrateKbps,
    targetFormat: 'original',
    targetQuality: payload.targetQuality,
    isTranscoded: false,
    conversionSummary: resolved.explanation,
    filename,
    license: source.license,
    status: 'pending',
    progressPct: 0,
    bytesLoaded: 0,
    bytesTotal: source.fileSizeBytes,
    speedBytesPerSec: 0,
    canResume: source.downloadUrl.startsWith('https://'),
    createdAt: new Date().toISOString(),
  };

  return {
    download: job,
    streamUrl: source.downloadUrl,
  };
}
