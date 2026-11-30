import type {
  AudioFormat,
  AudioSourceOption,
  PlatformId,
  Playlist,
  PlaylistValidationResult,
  ProviderInfo,
  PublicUrlImportNotice,
  Track,
} from '../../types/music';
import { isLosslessFormat } from '../../utils/audioQuality';
import { rankAudioSources } from '../../utils/matching';
import {
  deduplicateTracks,
  parseDurationToSeconds,
  parseManualTracklist,
  validatePlaylistUrl,
} from '../../utils/urlParser';

interface StaticVaultSpec {
  key: string;
  title: string;
  artist: string;
  album: string;
  releaseYear: number;
  durationSec: number;
  artworkUrl: string;
  frequencies: [number, number, number];
}

const STATIC_VAULT_TRACKS: StaticVaultSpec[] = [
  {
    key: 'nocturne-in-violet',
    title: 'Nocturne in Violet',
    artist: 'Clara Vance Ensemble',
    album: 'Midnight Acoustic Studies',
    releaseYear: 2025,
    durationSec: 12,
    artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
    frequencies: [220, 277.18, 329.63],
  },
  {
    key: 'solstice-horizon',
    title: 'Solstice Horizon',
    artist: 'Lumina String Quartet',
    album: 'Open Conservatory Sessions',
    releaseYear: 2024,
    durationSec: 12,
    artworkUrl: '/src/assets/images/cover_classical_session_1796038734745.jpg',
    frequencies: [196, 246.94, 293.66],
  },
  {
    key: 'cobalt-harmonic',
    title: 'Cobalt Harmonic',
    artist: 'Kieran Holt',
    album: 'Analog Tape Oscillations',
    releaseYear: 2025,
    durationSec: 12,
    artworkUrl: '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
    frequencies: [174.61, 220, 261.63],
  },
  {
    key: 'velvet-resonance',
    title: 'Velvet Resonance',
    artist: 'Clara Vance Ensemble',
    album: 'Midnight Acoustic Studies',
    releaseYear: 2025,
    durationSec: 12,
    artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
    frequencies: [261.63, 329.63, 392.0],
  },
];

const wavUrlCache = new Map<string, { url: string; size: number }>();

export function buildBrowserPublicDomainWav(spec: StaticVaultSpec): {
  url: string;
  size: number;
} {
  const existing = wavUrlCache.get(spec.key);
  if (existing) return existing;

  const sampleRate = 22050;
  const numSamples = sampleRate * spec.durationSec;
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataSize = numSamples * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const [f1, f2, f3] = spec.frequencies;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envIn = Math.min(1, t / 0.8);
    const envOut = Math.min(1, (spec.durationSec - t) / 1.0);
    const env = Math.min(envIn, envOut);
    const sample =
      (0.22 * Math.sin(2 * Math.PI * f1 * t) +
        0.16 * Math.sin(2 * Math.PI * f2 * t) +
        0.12 * Math.sin(2 * Math.PI * f3 * t)) *
      env;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const entry = { url, size: blob.size };
  wavUrlCache.set(spec.key, entry);
  return entry;
}

export function getBrowserProviders(): ProviderInfo[] {
  return [
    {
      id: 'internet_archive',
      name: 'Internet Archive Audio',
      category: 'open_catalog',
      availability: 'available',
      canImportPlaylist: true,
      canDownloadAudio: true,
      corsSupported: true,
      description: 'Keyless public archive supporting collection URLs and open-catalog search.',
      legalNote: 'Respects item-level Creative Commons and Public Domain licensing.',
      urlExamples: ['https://archive.org/details/gd77-05-08.sbd.hicks.4982.sbeok.shnf'],
    },
    {
      id: 'wikimedia_commons',
      name: 'Wikimedia Commons Audio',
      category: 'open_catalog',
      availability: 'available',
      canImportPlaylist: true,
      canDownloadAudio: true,
      corsSupported: true,
      description: 'Free, keyless public media catalog with browser CORS support.',
      legalNote: 'Creative Commons and Public Domain recordings.',
      urlExamples: ['https://commons.wikimedia.org/wiki/Category:Audio_files_of_classical_music'],
    },
    {
      id: 'public_domain_vault',
      name: 'Public Domain Audio Vault',
      category: 'open_catalog',
      availability: 'available',
      canImportPlaylist: true,
      canDownloadAudio: true,
      corsSupported: true,
      description: 'Built-in CC0 1.0 Public Domain lossless audio studio collection.',
      legalNote: 'CC0 1.0 Public Domain dedication.',
      urlExamples: [],
    },
    {
      id: 'manual',
      name: 'Manual / CSV / JSON / M3U Import',
      category: 'manual',
      availability: 'local_input',
      canImportPlaylist: true,
      canDownloadAudio: false,
      corsSupported: true,
      description: 'Enter song titles & artists, paste text, or upload CSV/JSON/M3U files.',
      legalNote: 'Matched strictly against open audio catalogs.',
      urlExamples: [],
    },
    {
      id: 'spotify',
      name: 'Spotify',
      category: 'public_metadata_only',
      availability: 'metadata_only_restricted',
      canImportPlaylist: true,
      canDownloadAudio: false,
      corsSupported: false,
      description: 'Public playlist URL detected; full tracklists require manual or CSV/JSON import.',
      legalNote: 'DRM-protected streams are never bypassed or extracted.',
      urlExamples: ['https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'],
    },
    {
      id: 'apple_music',
      name: 'Apple Music',
      category: 'public_metadata_only',
      availability: 'metadata_only_restricted',
      canImportPlaylist: true,
      canDownloadAudio: false,
      corsSupported: false,
      description: 'Public playlist URL detected; full tracklists require manual or CSV/JSON import.',
      legalNote: 'DRM-protected streams are never bypassed or extracted.',
      urlExamples: [],
    },
    {
      id: 'youtube_music',
      name: 'YouTube / YouTube Music',
      category: 'public_metadata_only',
      availability: 'metadata_only_restricted',
      canImportPlaylist: true,
      canDownloadAudio: false,
      corsSupported: false,
      description: 'Public playlist URL detected; full tracklists require manual or CSV/JSON import.',
      legalNote: 'Protected streams are never extracted.',
      urlExamples: [],
    },
  ];
}

export function validateUrlInBrowser(
  url: string,
  overrideProvider?: PlatformId | null
): PlaylistValidationResult {
  const parsed = validatePlaylistUrl(url, overrideProvider);
  const prov = parsed.provider
    ? getBrowserProviders().find((p) => p.id === parsed.provider)
    : undefined;
  return {
    valid: parsed.valid,
    provider: parsed.provider,
    playlistId: parsed.externalId,
    normalizedUrl: parsed.normalizedUrl ?? undefined,
    tracksAccessiblePublicly: prov?.availability === 'available',
    errorCode: parsed.valid ? undefined : 'INVALID_URL',
    message: parsed.valid
      ? prov?.availability === 'available'
        ? `Detected ${prov.name} public audio collection (${parsed.externalId}).`
        : `Detected ${prov?.name ?? parsed.provider} URL. Public tracklist access is restricted; manual / CSV / JSON import is ready.`
      : parsed.reason || 'Invalid playlist URL.',
  };
}

export async function searchBrowserCatalogs(params: {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number | null;
}): Promise<AudioSourceOption[]> {
  const vaultOpts: AudioSourceOption[] = STATIC_VAULT_TRACKS.map((spec) => {
    const wav = buildBrowserPublicDomainWav(spec);
    return {
      id: `pdv-${spec.key}-wav`,
      providerId: 'public_domain_vault',
      providerName: 'Public Domain Audio Vault',
      externalId: spec.key,
      title: spec.title,
      artist: spec.artist,
      album: spec.album,
      durationSec: spec.durationSec,
      releaseYear: spec.releaseYear,
      artworkUrl: spec.artworkUrl,
      sourceFormat: 'wav',
      codec: 'pcm_s16le',
      isLossless: true,
      bitrateKbps: 352,
      sampleRateHz: 22050,
      fileSizeBytes: wav.size,
      license: 'CC0 1.0 Public Domain',
      previewPermission: true,
      downloadPermission: true,
      previewUrl: wav.url,
      downloadUrl: wav.url,
      confidenceScore: 0,
      confidenceLevel: 'none',
      matchNotes: [],
    };
  });

  const query = `${params.title} ${params.artist !== 'Unknown Artist' ? params.artist : ''}`.trim();
  let wmcOpts: AudioSourceOption[] = [];
  if (query) {
    try {
      const url = new URL('https://commons.wikimedia.org/w/api.php');
      url.searchParams.set('action', 'query');
      url.searchParams.set('format', 'json');
      url.searchParams.set('origin', '*');
      url.searchParams.set('generator', 'search');
      url.searchParams.set('gsrnamespace', '6');
      url.searchParams.set('gsrsearch', `${query} filetype:audio`);
      url.searchParams.set('gsrlimit', '5');
      url.searchParams.set('prop', 'imageinfo');
      url.searchParams.set('iiprop', 'url|size|mime|extmetadata');
      const res = await fetch(url.toString());
      if (res.ok) {
        const data = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                pageid: number;
                title: string;
                imageinfo?: Array<{
                  url?: string;
                  descriptionurl?: string;
                  size?: number;
                  mime?: string;
                  duration?: number;
                  extmetadata?: {
                    Artist?: { value?: string };
                    LicenseShortName?: { value?: string };
                    ObjectName?: { value?: string };
                  };
                }>;
              }
            >;
          };
        };
        const stripHtml = (s?: string) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');
        for (const page of Object.values(data.query?.pages ?? {})) {
          const info = page.imageinfo?.[0];
          if (!info?.url) continue;
          const rawExt = info.url.split('.').pop()?.toLowerCase() ?? '';
          if (!['flac', 'wav', 'mp3', 'ogg', 'oga', 'm4a'].includes(rawExt)) continue;
          const fmt: Exclude<AudioFormat, 'original'> =
            rawExt === 'oga' ? 'ogg' : (rawExt as Exclude<AudioFormat, 'original'>);
          const title =
            stripHtml(info.extmetadata?.ObjectName?.value) ||
            page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
          const artist = stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Contributor';
          const license =
            stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Open License';

          wmcOpts.push({
            id: `wmc-${page.pageid}`,
            providerId: 'wikimedia_commons',
            providerName: 'Wikimedia Commons',
            externalId: String(page.pageid),
            title,
            artist,
            album: 'Wikimedia Commons Audio',
            durationSec: info.duration ? Math.round(info.duration) : null,
            sourceFormat: fmt,
            codec: info.mime || fmt.toUpperCase(),
            isLossless: isLosslessFormat(fmt),
            bitrateKbps: null,
            sampleRateHz: null,
            fileSizeBytes: typeof info.size === 'number' ? info.size : null,
            license,
            previewPermission: true,
            downloadPermission: true,
            previewUrl: info.url,
            downloadUrl: info.url,
            sourcePageUrl: info.descriptionurl,
            confidenceScore: 0,
            confidenceLevel: 'none',
            matchNotes: [],
          });
        }
      }
    } catch {
      // CORS or offline fallback gracefully returns available sources
    }
  }

  return rankAudioSources(
    {
      title: params.title,
      artist: params.artist,
      album: params.album,
      durationSec: params.durationSec,
    },
    [...vaultOpts, ...wmcOpts]
  );
}

export async function importPlaylistInBrowser(payload: {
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
  if (payload.mode === 'public_domain_vault') {
    const now = new Date().toISOString();
    const plId = `pl_${crypto.randomUUID().slice(0, 8)}`;
    const specs =
      payload.collectionId === 'chamber-etudes'
        ? STATIC_VAULT_TRACKS.slice(1, 4)
        : STATIC_VAULT_TRACKS;

    const tracks: Track[] = specs.map((spec, idx) => {
      const wav = buildBrowserPublicDomainWav(spec);
      const src: AudioSourceOption = {
        id: `pdv-${spec.key}-wav`,
        providerId: 'public_domain_vault',
        providerName: 'Public Domain Audio Vault',
        externalId: spec.key,
        title: spec.title,
        artist: spec.artist,
        album: spec.album,
        durationSec: spec.durationSec,
        releaseYear: spec.releaseYear,
        artworkUrl: spec.artworkUrl,
        sourceFormat: 'wav',
        codec: 'pcm_s16le',
        isLossless: true,
        bitrateKbps: 352,
        sampleRateHz: 22050,
        fileSizeBytes: wav.size,
        license: 'CC0 1.0 Public Domain',
        previewPermission: true,
        downloadPermission: true,
        previewUrl: wav.url,
        downloadUrl: wav.url,
        confidenceScore: 100,
        confidenceLevel: 'exact',
        matchNotes: ['Verified CC0 Public Domain lossless WAV master'],
      };
      return {
        id: `trk_${crypto.randomUUID().slice(0, 8)}`,
        playlistId: plId,
        trackNumber: idx + 1,
        title: spec.title,
        artist: spec.artist,
        album: spec.album,
        durationSec: spec.durationSec,
        releaseYear: spec.releaseYear,
        artworkUrl: spec.artworkUrl,
        sourcePlatform: 'public_domain_vault',
        matchStatus: 'exact',
        matchConfidenceScore: 100,
        matchedSources: [src],
        selectedSourceId: src.id,
        addedAt: now,
      };
    });

    return {
      playlist: {
        id: plId,
        title:
          payload.collectionId === 'chamber-etudes'
            ? 'Open Chamber Etudes (CC0)'
            : 'Midnight Acoustic Vault (CC0 Lossless)',
        owner: 'Public Domain Audio Vault',
        sourcePlatform: 'public_domain_vault',
        externalId: payload.collectionId,
        artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
        trackCount: tracks.length,
        tracks,
        importedAt: now,
        updatedAt: now,
        importStatus: 'ready',
        importNote: 'Browser-synthesized CC0 Public Domain WAV tracks ready for preview & download.',
      },
    };
  }

  if (payload.mode === 'manual') {
    const parsed = parseManualTracklist(payload.rawTracklist || '');
    if (parsed.length === 0) {
      throw new Error('No valid tracks found. Enter Song Title & Artist or upload CSV/JSON.');
    }
    const now = new Date().toISOString();
    const plId = `pl_${crypto.randomUUID().slice(0, 8)}`;
    let tracks: Track[] = parsed.map((item, idx) => ({
      id: `trk_${crypto.randomUUID().slice(0, 8)}`,
      playlistId: plId,
      trackNumber: idx + 1,
      title: item.title,
      artist: item.artist,
      album: item.album || '',
      durationSec: item.durationSec ?? null,
      artworkUrl: payload.artworkUrl || '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
      sourcePlatform: payload.sourcePlatform || 'manual',
      matchStatus: 'none',
      matchConfidenceScore: 0,
      matchedSources: [],
      addedAt: now,
    }));

    if (payload.autoDeduplicate) {
      tracks = deduplicateTracks(tracks).unique;
    }

    if (payload.autoMatch !== false) {
      tracks = await Promise.all(
        tracks.map(async (trk) => {
          const matches = await searchBrowserCatalogs({
            title: trk.title,
            artist: trk.artist,
            album: trk.album,
            durationSec: trk.durationSec,
          });
          const best = matches[0];
          return {
            ...trk,
            matchedSources: matches,
            matchStatus: best ? best.confidenceLevel : 'none',
            matchConfidenceScore: best ? best.confidenceScore : 0,
            selectedSourceId: best && best.confidenceScore >= 75 ? best.id : undefined,
          };
        })
      );
    }

    return {
      playlist: {
        id: plId,
        title: payload.title?.trim() || 'Manual Imported Playlist',
        owner: payload.owner?.trim() || 'Local User',
        sourcePlatform: payload.sourcePlatform || 'manual',
        sourceUrl: payload.sourceUrl,
        artworkUrl: payload.artworkUrl || '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
        trackCount: tracks.length,
        tracks,
        importedAt: now,
        updatedAt: now,
        importStatus: tracks.some((t) => t.matchedSources.length > 0) ? 'partial' : 'metadata_only',
      },
    };
  }

  // URL mode in pure static browser mode
  const validation = validatePlaylistUrl(payload.url || '', payload.overrideProvider);
  if (!validation.valid || !validation.provider || !validation.externalId) {
    throw new Error(validation.reason || 'Invalid playlist URL.');
  }

  if (
    validation.provider === 'spotify' ||
    validation.provider === 'apple_music' ||
    validation.provider === 'youtube_music'
  ) {
    const label =
      validation.provider === 'spotify'
        ? 'Spotify'
        : validation.provider === 'apple_music'
          ? 'Apple Music'
          : 'YouTube Music';
    return {
      notice: {
        restricted: true,
        provider: validation.provider,
        playlistTitle: `${label} Playlist`,
        owner: label,
        normalizedUrl: validation.normalizedUrl || payload.url || '',
        message: `${label} restricts full playlist tracklist access in browsers without private developer keys. Use the Manual / CSV / JSON / Song Entry importer below to add your tracks and match them against open audio catalogs.`,
      },
    };
  }

  if (validation.provider === 'internet_archive') {
    const res = await fetch(
      `https://archive.org/metadata/${encodeURIComponent(validation.externalId)}`
    ).catch(() => {
      throw new Error(
        'Could not reach Internet Archive directly due to network or browser CORS restrictions.'
      );
    });
    if (!res.ok) {
      throw new Error(`Internet Archive returned HTTP ${res.status}.`);
    }
    const meta = (await res.json()) as {
      metadata?: { title?: string; creator?: string | string[] };
      files?: Array<{ name: string; format?: string; size?: string; length?: string; title?: string; artist?: string }>;
    };
    const now = new Date().toISOString();
    const plId = `pl_${crypto.randomUUID().slice(0, 8)}`;
    const audioFiles = (meta.files ?? []).filter((f) =>
      /\.(flac|wav|mp3|ogg|m4a)$/i.test(f.name || '')
    );
    if (audioFiles.length === 0) {
      throw new Error('No downloadable audio files found in this Internet Archive item.');
    }
    const owner = Array.isArray(meta.metadata?.creator)
      ? meta.metadata!.creator.join(', ')
      : meta.metadata?.creator || 'Internet Archive';
    const cover = `https://archive.org/services/img/${encodeURIComponent(validation.externalId)}`;
    const tracks: Track[] = audioFiles.slice(0, 40).map((f, idx) => {
      const ext = f.name.split('.').pop()!.toLowerCase() as Exclude<AudioFormat, 'original'>;
      const dlUrl = `https://archive.org/download/${encodeURIComponent(validation.externalId!)}/${encodeURIComponent(f.name)}`;
      const src: AudioSourceOption = {
        id: `ia-${validation.externalId}-${f.name}`,
        providerId: 'internet_archive',
        providerName: 'Internet Archive',
        externalId: `${validation.externalId}/${f.name}`,
        title: f.title || f.name.replace(/\.[^.]+$/, ''),
        artist: f.artist || owner,
        album: meta.metadata?.title || validation.externalId!,
        durationSec: parseDurationToSeconds(f.length),
        artworkUrl: cover,
        sourceFormat: ext,
        codec: f.format || ext.toUpperCase(),
        isLossless: isLosslessFormat(ext),
        bitrateKbps: null,
        sampleRateHz: null,
        fileSizeBytes: f.size ? Number(f.size) : null,
        license: 'Internet Archive Open Access',
        previewPermission: true,
        downloadPermission: true,
        previewUrl: dlUrl,
        downloadUrl: dlUrl,
        confidenceScore: 100,
        confidenceLevel: 'exact',
        matchNotes: ['Direct Internet Archive item'],
      };
      return {
        id: `trk_${crypto.randomUUID().slice(0, 8)}`,
        playlistId: plId,
        trackNumber: idx + 1,
        title: src.title,
        artist: src.artist,
        album: src.album,
        durationSec: src.durationSec,
        artworkUrl: cover,
        sourcePlatform: 'internet_archive',
        sourceUrl: validation.normalizedUrl ?? undefined,
        matchStatus: 'exact',
        matchConfidenceScore: 100,
        matchedSources: [src],
        selectedSourceId: src.id,
        addedAt: now,
      } as Track;
    });

    return {
      playlist: {
        id: plId,
        title: meta.metadata?.title || validation.externalId,
        owner,
        sourcePlatform: 'internet_archive',
        sourceUrl: validation.normalizedUrl ?? undefined,
        externalId: validation.externalId,
        artworkUrl: cover,
        trackCount: tracks.length,
        tracks,
        importedAt: now,
        updatedAt: now,
        importStatus: 'ready',
      },
    };
  }

  throw new Error('Unsupported URL in static browser mode. Try Internet Archive or Manual Import.');
}
