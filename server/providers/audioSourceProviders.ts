import type { AudioFormat, AudioSourceOption } from '../../src/types/music';
import { isLosslessFormat } from '../../src/utils/audioQuality';
import { rankAudioSources } from '../../src/utils/matching';
import { parseDurationToSeconds } from '../../src/utils/urlParser';
import {
  ensureVaultTrackFile,
  PUBLIC_DOMAIN_VAULT_TRACKS,
} from '../services/audioProcessor';
import { safeFetch } from '../utils/security';

const SUPPORTED_AUDIO_EXTENSIONS = new Set(['flac', 'wav', 'mp3', 'ogg', 'm4a']);

function mapArchiveFormat(
  rawFormat: string | undefined,
  filename: string
): Exclude<AudioFormat, 'original'> | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (SUPPORTED_AUDIO_EXTENSIONS.has(ext)) {
    return ext as Exclude<AudioFormat, 'original'>;
  }
  const f = (rawFormat || '').toLowerCase();
  if (f.includes('flac')) return 'flac';
  if (f.includes('wave') || f.includes('wav')) return 'wav';
  if (f.includes('mp3') || f.includes('mpeg')) return 'mp3';
  if (f.includes('ogg') || f.includes('vorbis')) return 'ogg';
  if (f.includes('m4a') || f.includes('aac')) return 'm4a';
  return null;
}

export function isArchiveLicenseDownloadable(
  licenseUrl?: string,
  rights?: string
): {
  allowed: boolean;
  label: string;
} {
  const combined = `${licenseUrl || ''} ${rights || ''}`.toLowerCase();
  if (combined.includes('creativecommons.org')) {
    const match =
      combined.match(/licenses\/([a-z-]+)\/([\d.]+)/) ||
      combined.match(/publicdomain\/zero\/([\d.]+)/);
    const label = match
      ? `Creative Commons (${match[1]?.toUpperCase() || 'CC0'})`
      : 'Creative Commons';
    return { allowed: true, label };
  }
  if (
    combined.includes('publicdomain') ||
    combined.includes('public domain') ||
    combined.includes('cc0')
  ) {
    return { allowed: true, label: 'Public Domain' };
  }
  if (!combined.trim()) {
    return { allowed: true, label: 'Internet Archive Open Access' };
  }
  if (combined.includes('all rights reserved') || combined.includes('in copyright')) {
    return { allowed: false, label: 'Restricted Copyright' };
  }
  return { allowed: true, label: rights?.slice(0, 60) || 'Open Archive License' };
}

export async function searchPublicDomainVault(
  title: string,
  artist: string
): Promise<AudioSourceOption[]> {
  const results: AudioSourceOption[] = [];

  for (const spec of PUBLIC_DOMAIN_VAULT_TRACKS) {
    const probed = await ensureVaultTrackFile(spec);
    const isLossless = isLosslessFormat(spec.masterFormat);
    results.push({
      id: `pdv-${spec.key}-${spec.masterFormat}`,
      providerId: 'public_domain_vault',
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
      isLossless,
      bitrateKbps: probed.bitrateKbps,
      sampleRateHz: probed.sampleRateHz,
      fileSizeBytes: probed.fileSizeBytes,
      license: 'CC0 1.0 Public Domain',
      attribution: `${spec.artist} — Open Studio Synthesis`,
      previewPermission: true,
      downloadPermission: true,
      previewUrl: `/api/vault-audio/${spec.key}`,
      downloadUrl: `/api/vault-audio/${spec.key}`,
      sourcePageUrl: undefined,
      confidenceScore: 0,
      confidenceLevel: 'none',
      matchNotes: [],
    });
  }

  return rankAudioSources({ title, artist }, results);
}

export async function searchInternetArchiveAudio(
  query: string,
  limit = 6
): Promise<AudioSourceOption[]> {
  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').trim();
  if (!cleanQuery) return [];

  const searchUrl = new URL('https://archive.org/advancedsearch.php');
  searchUrl.searchParams.set('q', `(${cleanQuery}) AND mediatype:audio`);
  searchUrl.searchParams.set('fl[]', 'identifier,title,creator,date,licenseurl,rights');
  searchUrl.searchParams.set('rows', String(Math.min(limit, 8)));
  searchUrl.searchParams.set('output', 'json');

  try {
    const res = await safeFetch(searchUrl.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string;
          creator?: string | string[];
          date?: string;
          licenseurl?: string;
          rights?: string;
        }>;
      };
    };

    const docs = data?.response?.docs ?? [];
    const topDocs = docs.slice(0, 4);

    const perItemOptions = await Promise.all(
      topDocs.map(async (doc) => {
        if (!doc.identifier) return [] as AudioSourceOption[];
        const licenseCheck = isArchiveLicenseDownloadable(doc.licenseurl, doc.rights);
        try {
          const metaRes = await safeFetch(
            `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`,
            { headers: { Accept: 'application/json' } }
          );
          if (!metaRes.ok) return [];
          const meta = (await metaRes.json()) as {
            metadata?: {
              title?: string;
              creator?: string | string[];
              album?: string;
              date?: string;
              licenseurl?: string;
              rights?: string;
            };
            files?: Array<{
              name: string;
              source?: string;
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

          const files = meta.files ?? [];
          const itemTitle = meta.metadata?.title || doc.title || doc.identifier;
          const creatorRaw = meta.metadata?.creator ?? doc.creator;
          const itemArtist = Array.isArray(creatorRaw)
            ? creatorRaw[0] || 'Archive Artist'
            : creatorRaw || 'Archive Artist';
          const itemYearMatch = (meta.metadata?.date || doc.date || '').match(/\d{4}/);
          const releaseYear = itemYearMatch ? Number(itemYearMatch[0]) : null;
          const itemLicense = isArchiveLicenseDownloadable(
            meta.metadata?.licenseurl || doc.licenseurl,
            meta.metadata?.rights || doc.rights
          );

          const audioFiles = files.filter((f) => {
            if (!f.name || f.private === 'true') return false;
            if (f.name.endsWith('_spectrogram.png') || f.name.includes('__ia_thumb')) return false;
            return mapArchiveFormat(f.format, f.name) !== null;
          });

          return audioFiles.slice(0, 3).map((f): AudioSourceOption => {
            const fmt = mapArchiveFormat(f.format, f.name) || 'mp3';
            const lossless = isLosslessFormat(fmt);
            const encodedFile = f.name
              .split('/')
              .map((seg) => encodeURIComponent(seg))
              .join('/');
            const fileUrl = `https://archive.org/download/${encodeURIComponent(doc.identifier!)}/${encodedFile}`;
            const trackTitle = f.title || itemTitle;
            const bitrateKbps = f.bitrate ? Math.round(Number(f.bitrate)) : null;

            return {
              id: `ia-${doc.identifier}-${f.name}`,
              providerId: 'internet_archive',
              providerName: 'Internet Archive',
              externalId: `${doc.identifier}/${f.name}`,
              title: String(trackTitle),
              artist: String(f.artist || itemArtist),
              album: String(f.album || meta.metadata?.album || itemTitle),
              durationSec: parseDurationToSeconds(f.length),
              releaseYear,
              artworkUrl: `https://archive.org/services/img/${encodeURIComponent(doc.identifier!)}`,
              sourceFormat: fmt,
              codec: f.format || fmt.toUpperCase(),
              isLossless: lossless,
              bitrateKbps: Number.isFinite(bitrateKbps) ? bitrateKbps : null,
              sampleRateHz: null,
              fileSizeBytes: f.size ? Number(f.size) : null,
              license: itemLicense.label,
              attribution: `${itemArtist} (archive.org/details/${doc.identifier})`,
              previewPermission: itemLicense.allowed,
              downloadPermission: itemLicense.allowed && licenseCheck.allowed,
              previewUrl: itemLicense.allowed ? fileUrl : undefined,
              downloadUrl: fileUrl,
              sourcePageUrl: `https://archive.org/details/${encodeURIComponent(doc.identifier!)}`,
              confidenceScore: 0,
              confidenceLevel: 'none',
              matchNotes: [],
            };
          });
        } catch {
          return [] as AudioSourceOption[];
        }
      })
    );

    return perItemOptions.flat();
  } catch {
    return [];
  }
}

export async function searchWikimediaCommonsAudio(
  query: string,
  limit = 6
): Promise<AudioSourceOption[]> {
  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').trim();
  if (!cleanQuery) return [];

  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${cleanQuery} filetype:audio`);
  url.searchParams.set('gsrlimit', String(Math.min(limit, 8)));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|mime|extmetadata');

  try {
    const res = await safeFetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'MusicVault/1.0' },
    });
    if (!res.ok) return [];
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

    const pages = Object.values(data.query?.pages ?? {});
    const options: AudioSourceOption[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      const ext = info.url.split('.').pop()?.toLowerCase() ?? '';
      if (!SUPPORTED_AUDIO_EXTENSIONS.has(ext) && ext !== 'oga') continue;
      const sourceFormat: Exclude<AudioFormat, 'original'> =
        ext === 'oga' ? 'ogg' : (ext as Exclude<AudioFormat, 'original'>);

      const rawTitle = page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const stripHtml = (s?: string) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');
      const artist = stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Contributor';
      const license = stripHtml(info.extmetadata?.LicenseShortName?.value) || 'Wikimedia Open License';
      const objTitle = stripHtml(info.extmetadata?.ObjectName?.value) || rawTitle;

      options.push({
        id: `wmc-${page.pageid}`,
        providerId: 'wikimedia_commons',
        providerName: 'Wikimedia Commons',
        externalId: String(page.pageid),
        title: objTitle,
        artist,
        album: 'Wikimedia Commons Audio',
        durationSec: info.duration ? Math.round(info.duration) : null,
        sourceFormat,
        codec: info.mime || sourceFormat.toUpperCase(),
        isLossless: isLosslessFormat(sourceFormat),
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
        confidenceScore: 0,
        confidenceLevel: 'none',
        matchNotes: [],
      });
    }

    return options;
  } catch {
    return [];
  }
}

export async function searchAllAuthorizedSources(params: {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number | null;
  includeExternal?: boolean;
}): Promise<AudioSourceOption[]> {
  const query = `${params.title} ${params.artist !== 'Unknown Artist' ? params.artist : ''}`.trim();

  const [vaultResults, iaResults, wmcResults] = await Promise.all([
    searchPublicDomainVault(params.title, params.artist),
    params.includeExternal !== false ? searchInternetArchiveAudio(query, 5) : Promise.resolve([]),
    params.includeExternal !== false ? searchWikimediaCommonsAudio(query, 5) : Promise.resolve([]),
  ]);

  const combined = [...vaultResults, ...iaResults, ...wmcResults];
  return rankAudioSources(
    {
      title: params.title,
      artist: params.artist,
      album: params.album,
      durationSec: params.durationSec,
    },
    combined
  );
}
