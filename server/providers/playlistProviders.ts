import crypto from 'node:crypto';
import type {
  AudioFormat,
  PlatformId,
  Playlist,
  PublicUrlImportNotice,
  Track,
} from '../../src/types/music';
import { isLosslessFormat } from '../../src/utils/audioQuality';
import {
  deduplicateTracks,
  parseDurationToSeconds,
  parseManualTracklist,
  validatePlaylistUrl,
} from '../../src/utils/urlParser';
import {
  ensureVaultTrackFile,
  PUBLIC_DOMAIN_VAULT_TRACKS,
} from '../services/audioProcessor';
import { safeFetch } from '../utils/security';
import {
  isArchiveLicenseDownloadable,
  searchAllAuthorizedSources,
} from './audioSourceProviders';

export class ProviderError extends Error {
  code: string;
  status: number;
  provider: PlatformId;

  constructor(options: {
    message: string;
    code: string;
    status?: number;
    provider: PlatformId;
  }) {
    super(options.message);
    this.code = options.code;
    this.status = options.status ?? 400;
    this.provider = options.provider;
  }
}

export async function fetchPublicStreamingOembedNotice(
  provider: 'spotify' | 'apple_music' | 'youtube_music',
  normalizedUrl: string
): Promise<PublicUrlImportNotice> {
  let playlistTitle =
    provider === 'spotify'
      ? 'Spotify Playlist'
      : provider === 'apple_music'
        ? 'Apple Music Playlist'
        : 'YouTube Music Playlist';
  let owner =
    provider === 'spotify'
      ? 'Spotify'
      : provider === 'apple_music'
        ? 'Apple Music'
        : 'YouTube';
  let artworkUrl: string | undefined;

  if (provider === 'spotify') {
    try {
      const res = await safeFetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(normalizedUrl)}`
      );
      if (res.ok) {
        const json = (await res.json()) as {
          title?: string;
          thumbnail_url?: string;
          provider_name?: string;
        };
        if (json.title) playlistTitle = json.title;
        if (json.thumbnail_url) artworkUrl = json.thumbnail_url;
      }
    } catch {
      // Public oEmbed unavailable or blocked; fall back gracefully
    }
  } else if (provider === 'youtube_music') {
    try {
      const res = await safeFetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`
      );
      if (res.ok) {
        const json = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (json.title) playlistTitle = json.title;
        if (json.author_name) owner = json.author_name;
        if (json.thumbnail_url) artworkUrl = json.thumbnail_url;
      }
    } catch {
      // Public oEmbed unavailable
    }
  }

  const label =
    provider === 'spotify'
      ? 'Spotify'
      : provider === 'apple_music'
        ? 'Apple Music'
        : 'YouTube Music';

  return {
    restricted: true,
    provider,
    playlistTitle,
    owner,
    artworkUrl,
    normalizedUrl,
    message: `${label} restricts automated full-tracklist extraction without private developer credentials. MusicVault retrieved available public playlist metadata and prepared the Manual / CSV / JSON importer below so you can add tracks and match them against open audio catalogs.`,
  };
}

export async function importInternetArchivePlaylist(
  identifier: string,
  sourceUrl: string
): Promise<Playlist> {
  const res = await safeFetch(
    `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
    { headers: { Accept: 'application/json' } }
  );

  if (!res.ok) {
    throw new ProviderError({
      provider: 'internet_archive',
      code: 'PROVIDER_ERROR',
      status: res.status,
      message: `Internet Archive returned HTTP ${res.status} for item "${identifier}".`,
    });
  }

  const meta = (await res.json()) as {
    metadata?: {
      identifier?: string;
      title?: string;
      description?: string;
      creator?: string | string[];
      date?: string;
      licenseurl?: string;
      rights?: string;
    };
    files?: Array<{
      name: string;
      format?: string;
      size?: string;
      length?: string;
      bitrate?: string;
      title?: string;
      artist?: string;
      album?: string;
      private?: string;
    }>;
  };

  if (!meta.metadata) {
    throw new ProviderError({
      provider: 'internet_archive',
      code: 'PLAYLIST_NOT_FOUND',
      status: 404,
      message: `No metadata found on Internet Archive for "${identifier}".`,
    });
  }

  const creatorRaw = meta.metadata.creator;
  const owner = Array.isArray(creatorRaw)
    ? creatorRaw.join(', ')
    : creatorRaw || 'Internet Archive';
  const licenseInfo = isArchiveLicenseDownloadable(
    meta.metadata.licenseurl,
    meta.metadata.rights
  );
  const yearMatch = (meta.metadata.date || '').match(/\d{4}/);
  const releaseYear = yearMatch ? Number(yearMatch[0]) : null;
  const coverUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;

  const groupedByStem = new Map<
    string,
    {
      title: string;
      artist: string;
      album: string;
      durationSec: number | null;
      sources: Array<{
        file: NonNullable<typeof meta.files>[number];
        fmt: Exclude<AudioFormat, 'original'>;
      }>;
    }
  >();

  for (const file of meta.files ?? []) {
    if (!file.name || file.private === 'true') continue;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['flac', 'wav', 'mp3', 'ogg', 'm4a'].includes(ext)) continue;

    const stem = file.name.replace(/\.[^.]+$/, '');
    const fmt = ext as Exclude<AudioFormat, 'original'>;
    const existing = groupedByStem.get(stem);
    const trackTitle =
      file.title || stem.split('/').pop()?.replace(/[_-]+/g, ' ') || stem;

    if (existing) {
      existing.sources.push({ file, fmt });
      if (!existing.durationSec) existing.durationSec = parseDurationToSeconds(file.length);
    } else {
      groupedByStem.set(stem, {
        title: String(trackTitle),
        artist: String(file.artist || owner),
        album: String(file.album || meta.metadata.title || identifier),
        durationSec: parseDurationToSeconds(file.length),
        sources: [{ file, fmt }],
      });
    }
  }

  const now = new Date().toISOString();
  const internalPlaylistId = `pl_${crypto.randomUUID().slice(0, 8)}`;
  const tracks: Track[] = [];

  for (const [, entry] of groupedByStem) {
    const options = entry.sources
      .map(({ file, fmt }) => {
        const lossless = isLosslessFormat(fmt);
        const encodedFile = file.name
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const url = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedFile}`;
        const br = file.bitrate ? Math.round(Number(file.bitrate)) : null;

        return {
          id: `ia-${identifier}-${file.name}`,
          providerId: 'internet_archive' as const,
          providerName: 'Internet Archive',
          externalId: `${identifier}/${file.name}`,
          title: entry.title,
          artist: entry.artist,
          album: entry.album,
          durationSec: entry.durationSec,
          releaseYear,
          artworkUrl: coverUrl,
          sourceFormat: fmt,
          codec: file.format || fmt.toUpperCase(),
          isLossless: lossless,
          bitrateKbps: Number.isFinite(br) ? br : null,
          sampleRateHz: null,
          fileSizeBytes: file.size ? Number(file.size) : null,
          license: licenseInfo.label,
          attribution: `${entry.artist} (archive.org/details/${identifier})`,
          previewPermission: licenseInfo.allowed,
          downloadPermission: licenseInfo.allowed,
          previewUrl: licenseInfo.allowed ? url : undefined,
          downloadUrl: url,
          sourcePageUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
          confidenceScore: 100,
          confidenceLevel: 'exact' as const,
          matchNotes: ['Direct Internet Archive item source'],
        };
      })
      .sort((a, b) =>
        a.isLossless === b.isLossless
          ? (b.bitrateKbps ?? 0) - (a.bitrateKbps ?? 0)
          : a.isLossless
            ? -1
            : 1
      );

    tracks.push({
      id: `trk_${crypto.randomUUID().slice(0, 8)}`,
      playlistId: internalPlaylistId,
      trackNumber: tracks.length + 1,
      title: entry.title,
      artist: entry.artist,
      album: entry.album,
      durationSec: entry.durationSec,
      releaseYear,
      artworkUrl: coverUrl,
      sourcePlatform: 'internet_archive',
      externalUrl: sourceUrl,
      matchStatus: 'exact',
      matchConfidenceScore: 100,
      matchedSources: options,
      selectedSourceId: options[0]?.id,
      addedAt: now,
    });
  }

  if (tracks.length === 0) {
    throw new ProviderError({
      provider: 'internet_archive',
      code: 'EMPTY_PLAYLIST',
      status: 422,
      message:
        'This Internet Archive item does not contain downloadable audio files (FLAC/WAV/MP3/OGG/M4A).',
    });
  }

  return {
    id: internalPlaylistId,
    title: meta.metadata.title || identifier,
    description:
      typeof meta.metadata.description === 'string'
        ? meta.metadata.description.slice(0, 280)
        : '',
    owner,
    sourcePlatform: 'internet_archive',
    sourceUrl,
    externalId: identifier,
    artworkUrl: coverUrl,
    trackCount: tracks.length,
    tracks,
    importedAt: now,
    updatedAt: now,
    importStatus: 'ready',
    importNote: `Imported ${tracks.length} tracks directly from Internet Archive (${licenseInfo.label}).`,
  };
}

export async function importWikimediaCategoryPlaylist(
  categoryTitle: string,
  sourceUrl: string
): Promise<Playlist> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');
  url.searchParams.set('generator', 'categorymembers');
  url.searchParams.set('gcmtitle', categoryTitle);
  url.searchParams.set('gcmtype', 'file');
  url.searchParams.set('gcmlimit', '20');
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|mime|extmetadata');

  const res = await safeFetch(url.toString(), {
    headers: { Accept: 'application/json', 'User-Agent': 'MusicVault/1.0' },
  });
  if (!res.ok) {
    throw new ProviderError({
      provider: 'wikimedia_commons',
      code: 'PROVIDER_ERROR',
      status: res.status,
      message: `Wikimedia Commons returned HTTP ${res.status}.`,
    });
  }

  const json = (await res.json()) as {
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

  const now = new Date().toISOString();
  const internalPlaylistId = `pl_${crypto.randomUUID().slice(0, 8)}`;
  const tracks: Track[] = [];

  for (const page of Object.values(json.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info?.url) continue;
    const rawExt = info.url.split('.').pop()?.toLowerCase() ?? '';
    if (!['flac', 'wav', 'mp3', 'ogg', 'oga', 'm4a'].includes(rawExt)) continue;
    const fmt: Exclude<AudioFormat, 'original'> =
      rawExt === 'oga' ? 'ogg' : (rawExt as Exclude<AudioFormat, 'original'>);

    const stripHtml = (s?: string) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');
    const title =
      stripHtml(info.extmetadata?.ObjectName?.value) ||
      page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const artist = stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Contributor';
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Open License';

    const src = {
      id: `wmc-${page.pageid}`,
      providerId: 'wikimedia_commons' as const,
      providerName: 'Wikimedia Commons',
      externalId: String(page.pageid),
      title,
      artist,
      album: categoryTitle.replace(/^Category:/i, '').replace(/_/g, ' '),
      durationSec: info.duration ? Math.round(info.duration) : null,
      sourceFormat: fmt,
      codec: info.mime || fmt.toUpperCase(),
      isLossless: isLosslessFormat(fmt),
      bitrateKbps: null,
      sampleRateHz: null,
      fileSizeBytes: typeof info.size === 'number' ? info.size : null,
      license,
      attribution: `${artist} (Wikimedia Commons)`,
      previewPermission: true,
      downloadPermission: true,
      previewUrl: info.url,
      downloadUrl: info.url,
      sourcePageUrl: info.descriptionurl,
      confidenceScore: 100,
      confidenceLevel: 'exact' as const,
      matchNotes: ['Direct Wikimedia Commons public audio file'],
    };

    tracks.push({
      id: `trk_${crypto.randomUUID().slice(0, 8)}`,
      playlistId: internalPlaylistId,
      trackNumber: tracks.length + 1,
      title,
      artist,
      album: src.album,
      durationSec: src.durationSec,
      sourcePlatform: 'wikimedia_commons',
      externalUrl: info.descriptionurl,
      matchStatus: 'exact',
      matchConfidenceScore: 100,
      matchedSources: [src],
      selectedSourceId: src.id,
      addedAt: now,
    });
  }

  if (tracks.length === 0) {
    throw new ProviderError({
      provider: 'wikimedia_commons',
      code: 'EMPTY_PLAYLIST',
      status: 422,
      message: 'No audio files were found in this Wikimedia Commons category.',
    });
  }

  return {
    id: internalPlaylistId,
    title: categoryTitle.replace(/^Category:/i, '').replace(/_/g, ' '),
    owner: 'Wikimedia Commons',
    sourcePlatform: 'wikimedia_commons',
    sourceUrl,
    externalId: categoryTitle,
    artworkUrl: '/src/assets/images/cover_classical_session_1796038734745.jpg',
    trackCount: tracks.length,
    tracks,
    importedAt: now,
    updatedAt: now,
    importStatus: 'ready',
    importNote: `Imported ${tracks.length} open audio files from Wikimedia Commons.`,
  };
}

export async function importPublicDomainShowcasePlaylist(
  collectionId = 'midnight-studio-sessions'
): Promise<Playlist> {
  const now = new Date().toISOString();
  const internalPlaylistId = `pl_${crypto.randomUUID().slice(0, 8)}`;

  const specs =
    collectionId === 'chamber-etudes'
      ? PUBLIC_DOMAIN_VAULT_TRACKS.slice(1, 5)
      : PUBLIC_DOMAIN_VAULT_TRACKS;

  const tracks: Track[] = [];
  for (const spec of specs) {
    const probed = await ensureVaultTrackFile(spec);
    const sourceOption = {
      id: `pdv-${spec.key}-${spec.masterFormat}`,
      providerId: 'public_domain_vault' as const,
      providerName: 'Public Domain Audio Vault',
      externalId: spec.key,
      title: spec.title,
      artist: spec.artist,
      album: spec.album,
      durationSec: probed.durationSec,
      releaseYear: spec.releaseYear,
      artworkUrl: spec.artworkUrl,
      sourceFormat: spec.masterFormat,
      codec: probed.codec,
      isLossless: true,
      bitrateKbps: probed.bitrateKbps,
      sampleRateHz: probed.sampleRateHz,
      fileSizeBytes: probed.fileSizeBytes,
      license: 'CC0 1.0 Public Domain',
      attribution: `${spec.artist} — Open Studio Synthesis`,
      previewPermission: true,
      downloadPermission: true,
      previewUrl: `/api/vault-audio/${spec.key}`,
      downloadUrl: `/api/vault-audio/${spec.key}`,
      confidenceScore: 100,
      confidenceLevel: 'exact' as const,
      matchNotes: ['Verified CC0 Public Domain lossless studio master'],
    };

    tracks.push({
      id: `trk_${crypto.randomUUID().slice(0, 8)}`,
      playlistId: internalPlaylistId,
      trackNumber: tracks.length + 1,
      title: spec.title,
      artist: spec.artist,
      album: spec.album,
      durationSec: probed.durationSec,
      releaseYear: spec.releaseYear,
      artworkUrl: spec.artworkUrl,
      sourcePlatform: 'public_domain_vault',
      matchStatus: 'exact',
      matchConfidenceScore: 100,
      matchedSources: [sourceOption],
      selectedSourceId: sourceOption.id,
      addedAt: now,
    });
  }

  return {
    id: internalPlaylistId,
    title:
      collectionId === 'chamber-etudes'
        ? 'Open Chamber Etudes (CC0)'
        : 'Midnight Acoustic Vault (CC0 Lossless)',
    description:
      'Public-domain lossless FLAC and WAV studio tracks for verifying track matching, FFmpeg quality conversion, and ZIP archiving.',
    owner: 'Public Domain Audio Vault',
    sourcePlatform: 'public_domain_vault',
    externalId: collectionId,
    artworkUrl: '/src/assets/images/cover_ambient_archive_1796038734585.jpg',
    trackCount: tracks.length,
    tracks,
    importedAt: now,
    updatedAt: now,
    importStatus: 'ready',
    importNote:
      'Public domain CC0 lossless collection ready for audio preview, conversion, and download.',
  };
}

export async function importManualPlaylist(params: {
  title: string;
  owner?: string;
  rawTracklist: string;
  sourcePlatform?: PlatformId;
  sourceUrl?: string;
  artworkUrl?: string;
  autoDeduplicate?: boolean;
  autoMatch?: boolean;
}): Promise<Playlist> {
  const parsed = parseManualTracklist(params.rawTracklist);
  if (parsed.length === 0) {
    throw new ProviderError({
      provider: 'manual',
      code: 'EMPTY_PLAYLIST',
      status: 422,
      message:
        'No valid tracks could be parsed. Provide lines like "Artist - Song Title", CSV, M3U, or JSON.',
    });
  }

  const now = new Date().toISOString();
  const internalPlaylistId = `pl_${crypto.randomUUID().slice(0, 8)}`;

  let tracks: Track[] = parsed.map((item, idx) => ({
    id: `trk_${crypto.randomUUID().slice(0, 8)}`,
    playlistId: internalPlaylistId,
    trackNumber: idx + 1,
    title: item.title,
    artist: item.artist,
    album: item.album || '',
    durationSec: item.durationSec ?? null,
    artworkUrl: params.artworkUrl || '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
    sourcePlatform: params.sourcePlatform || 'manual',
    matchStatus: 'none',
    matchConfidenceScore: 0,
    matchedSources: [],
    addedAt: now,
  }));

  if (params.autoDeduplicate) {
    tracks = deduplicateTracks(tracks).unique;
  }

  if (params.autoMatch) {
    tracks = await Promise.all(
      tracks.map(async (trk) => {
        const matches = await searchAllAuthorizedSources({
          title: trk.title,
          artist: trk.artist,
          album: trk.album,
          durationSec: trk.durationSec,
          includeExternal: true,
        });
        const best = matches[0];
        const autoSelected = best && best.confidenceScore >= 75 ? best.id : undefined;
        return {
          ...trk,
          matchedSources: matches,
          matchStatus: best ? best.confidenceLevel : 'none',
          matchConfidenceScore: best ? best.confidenceScore : 0,
          selectedSourceId: autoSelected,
        };
      })
    );
  }

  const downloadableCount = tracks.filter((t) =>
    t.matchedSources.some((s) => s.downloadPermission)
  ).length;

  return {
    id: internalPlaylistId,
    title: params.title.trim() || 'Manual Imported Playlist',
    owner: params.owner?.trim() || 'Local User',
    sourcePlatform: params.sourcePlatform || 'manual',
    sourceUrl: params.sourceUrl,
    artworkUrl: params.artworkUrl || '/src/assets/images/cover_electronic_vault_1796038734010.jpg',
    trackCount: tracks.length,
    tracks,
    importedAt: now,
    updatedAt: now,
    importStatus: downloadableCount > 0 ? 'partial' : 'metadata_only',
    importNote:
      downloadableCount > 0
        ? `Imported ${tracks.length} tracks; ${downloadableCount} matched to authorized open audio catalogs.`
        : `Imported ${tracks.length} tracks. Run Track Matching to search authorized open catalogs.`,
  };
}

export async function importPlaylistFromUrl(params: {
  url: string;
  overrideProvider?: PlatformId | null;
}): Promise<{ playlist?: Playlist; notice?: PublicUrlImportNotice }> {
  const validation = validatePlaylistUrl(params.url, params.overrideProvider);
  if (!validation.valid || !validation.provider || !validation.externalId) {
    throw new ProviderError({
      provider: validation.provider ?? 'manual',
      code: 'INVALID_URL',
      status: 400,
      message: validation.reason || 'Invalid playlist URL.',
    });
  }

  const normalizedUrl = validation.normalizedUrl || params.url;

  switch (validation.provider) {
    case 'internet_archive':
      return { playlist: await importInternetArchivePlaylist(validation.externalId, normalizedUrl) };
    case 'wikimedia_commons':
      return { playlist: await importWikimediaCategoryPlaylist(validation.externalId, normalizedUrl) };
    case 'spotify':
    case 'apple_music':
    case 'youtube_music':
      return {
        notice: await fetchPublicStreamingOembedNotice(validation.provider, normalizedUrl),
      };
    default:
      throw new ProviderError({
        provider: validation.provider,
        code: 'UNSUPPORTED_PROVIDER',
        status: 400,
        message: 'This URL does not point to a supported public audio catalog.',
      });
  }
}
