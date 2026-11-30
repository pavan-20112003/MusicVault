import type { PlatformId, Track } from '../types/music';

export interface ParsedPlaylistUrl {
  valid: boolean;
  provider: PlatformId | null;
  externalId: string | null;
  normalizedUrl: string | null;
  reason?: string;
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function identifyProviderFromUrl(rawUrl: string): PlatformId | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('spotify:playlist:')) {
    return 'spotify';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  if (host === 'open.spotify.com' || host.endsWith('.spotify.com')) {
    return 'spotify';
  }
  if (host === 'music.apple.com' || host === 'itunes.apple.com') {
    return 'apple_music';
  }
  if (
    host === 'music.youtube.com' ||
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com'
  ) {
    return 'youtube_music';
  }
  if (host === 'archive.org' || host === 'www.archive.org') {
    return 'internet_archive';
  }
  if (host === 'commons.wikimedia.org') {
    return 'wikimedia_commons';
  }

  return null;
}

export function validatePlaylistUrl(
  rawUrl: string,
  overrideProvider?: PlatformId | null
): ParsedPlaylistUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      provider: null,
      externalId: null,
      normalizedUrl: null,
      reason: 'Please enter a playlist URL.',
    };
  }

  // Handle Spotify URI form: spotify:playlist:<id>
  if (trimmed.startsWith('spotify:playlist:')) {
    const id = trimmed.slice('spotify:playlist:'.length).trim();
    if (/^[a-zA-Z0-9]{10,40}$/.test(id)) {
      return {
        valid: true,
        provider: 'spotify',
        externalId: id,
        normalizedUrl: `https://open.spotify.com/playlist/${id}`,
      };
    }
    return {
      valid: false,
      provider: 'spotify',
      externalId: null,
      normalizedUrl: null,
      reason: 'Invalid Spotify playlist URI format.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      provider: overrideProvider ?? null,
      externalId: null,
      normalizedUrl: null,
      reason: 'Invalid URL syntax. Provide a full https:// playlist link.',
    };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      provider: null,
      externalId: null,
      normalizedUrl: null,
      reason: 'Only http and https URLs are supported.',
    };
  }

  const detected = identifyProviderFromUrl(trimmed);
  const provider = detected ?? overrideProvider ?? null;

  if (!provider) {
    return {
      valid: false,
      provider: null,
      externalId: null,
      normalizedUrl: null,
      reason:
        'Unsupported music platform URL. Supported platforms: Spotify, Apple Music, YouTube Music, Internet Archive, Wikimedia Commons, or Manual Import.',
    };
  }

  const pathname = parsed.pathname;

  if (provider === 'spotify') {
    const match = pathname.match(/\/playlist\/([a-zA-Z0-9]+)/);
    if (!match) {
      return {
        valid: false,
        provider: 'spotify',
        externalId: null,
        normalizedUrl: null,
        reason: 'Spotify URL must point to a playlist (e.g., https://open.spotify.com/playlist/...).',
      };
    }
    return {
      valid: true,
      provider: 'spotify',
      externalId: match[1],
      normalizedUrl: `https://open.spotify.com/playlist/${match[1]}`,
    };
  }

  if (provider === 'apple_music') {
    const match = pathname.match(/\/playlist\/[^/]+\/(pl\.[a-zA-Z0-9-]+)/);
    if (!match) {
      return {
        valid: false,
        provider: 'apple_music',
        externalId: null,
        normalizedUrl: null,
        reason: 'Apple Music URL must contain a valid playlist ID (pl....).',
      };
    }
    return {
      valid: true,
      provider: 'apple_music',
      externalId: match[1],
      normalizedUrl: parsed.toString(),
    };
  }

  if (provider === 'youtube_music') {
    const listId = parsed.searchParams.get('list');
    if (!listId || !/^[a-zA-Z0-9_-]{8,120}$/.test(listId)) {
      return {
        valid: false,
        provider: 'youtube_music',
        externalId: null,
        normalizedUrl: null,
        reason: 'YouTube / YouTube Music URL must include a valid ?list= playlist ID.',
      };
    }
    return {
      valid: true,
      provider: 'youtube_music',
      externalId: listId,
      normalizedUrl: parsed.toString(),
    };
  }

  if (provider === 'internet_archive') {
    const match = pathname.match(/\/(?:details|metadata)\/([a-zA-Z0-9._-]+)/);
    if (!match) {
      return {
        valid: false,
        provider: 'internet_archive',
        externalId: null,
        normalizedUrl: null,
        reason: 'Internet Archive URL must point to /details/<identifier>.',
      };
    }
    return {
      valid: true,
      provider: 'internet_archive',
      externalId: match[1],
      normalizedUrl: `https://archive.org/details/${match[1]}`,
    };
  }

  if (provider === 'wikimedia_commons') {
    const match = pathname.match(/\/wiki\/(Category:[^/]+)/i);
    if (!match) {
      return {
        valid: false,
        provider: 'wikimedia_commons',
        externalId: null,
        normalizedUrl: null,
        reason: 'Wikimedia Commons URL must point to /wiki/Category:<Name>.',
      };
    }
    return {
      valid: true,
      provider: 'wikimedia_commons',
      externalId: decodeURIComponent(match[1]),
      normalizedUrl: parsed.toString(),
    };
  }

  return {
    valid: false,
    provider,
    externalId: null,
    normalizedUrl: null,
    reason: 'Could not extract a playlist identifier from the provided URL.',
  };
}

export function parseDurationToSeconds(raw: string | number | undefined | null): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return num > 0 ? Math.round(num) : null;
  }

  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + Math.round(parts[1]);
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + Math.round(parts[2]);
  }
  return null;
}

export interface ManualTrackInput {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number | null;
}

export function parseManualTracklist(rawInput: string): ManualTrackInput[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // Try JSON array first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.tracks)
          ? parsed.tracks
          : [];
      const results: ManualTrackInput[] = [];
      for (const item of list) {
        if (item && typeof item === 'object' && typeof item.title === 'string') {
          results.push({
            title: item.title.trim(),
            artist: typeof item.artist === 'string' && item.artist.trim() ? item.artist.trim() : 'Unknown Artist',
            album: typeof item.album === 'string' ? item.album.trim() : '',
            durationSec: parseDurationToSeconds(item.durationSec ?? item.duration),
          });
        }
      }
      if (results.length > 0) return results;
    } catch {
      // Fall through to line-by-line parsing
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  // Detect M3U
  if (lines[0]?.toUpperCase().startsWith('#EXTM3U')) {
    const m3uTracks: ManualTrackInput[] = [];
    for (const line of lines) {
      if (line.toUpperCase().startsWith('#EXTINF:')) {
        const meta = line.slice('#EXTINF:'.length);
        const commaIdx = meta.indexOf(',');
        if (commaIdx !== -1) {
          const durStr = meta.slice(0, commaIdx).trim();
          const label = meta.slice(commaIdx + 1).trim();
          const dashParts = label.split(/\s+-\s+/);
          const artist = dashParts.length > 1 ? dashParts[0].trim() : 'Unknown Artist';
          const title = dashParts.length > 1 ? dashParts.slice(1).join(' - ').trim() : label;
          if (title) {
            m3uTracks.push({
              title,
              artist,
              album: '',
              durationSec: parseDurationToSeconds(durStr),
            });
          }
        }
      }
    }
    if (m3uTracks.length > 0) return m3uTracks;
  }

  // Detect CSV header
  const firstLower = lines[0]?.toLowerCase() ?? '';
  if (firstLower.includes(',') && (firstLower.includes('title') || firstLower.includes('artist'))) {
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const titleIdx = headers.findIndex((h) => h === 'title' || h === 'track' || h === 'song');
    const artistIdx = headers.findIndex((h) => h === 'artist' || h === 'artists');
    const albumIdx = headers.findIndex((h) => h === 'album');
    const durIdx = headers.findIndex((h) => h.includes('duration') || h === 'length');

    if (titleIdx !== -1) {
      const csvTracks: ManualTrackInput[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i]);
        const title = cols[titleIdx]?.trim();
        if (!title) continue;
        csvTracks.push({
          title,
          artist: (artistIdx !== -1 ? cols[artistIdx]?.trim() : '') || 'Unknown Artist',
          album: (albumIdx !== -1 ? cols[albumIdx]?.trim() : '') || '',
          durationSec: durIdx !== -1 ? parseDurationToSeconds(cols[durIdx]) : null,
        });
      }
      if (csvTracks.length > 0) return csvTracks;
    }
  }

  // Standard "Artist - Title" or "1. Artist - Title | Album | 3:45" line parsing
  const tracks: ManualTrackInput[] = [];
  for (const rawLine of lines) {
    if (rawLine.startsWith('#')) continue;
    const cleaned = rawLine.replace(/^\d+[.)]\s+/, '').trim();
    if (!cleaned) continue;

    if (cleaned.includes('|')) {
      const parts = cleaned.split('|').map((p) => p.trim());
      const [first, second, third, fourth] = parts;
      if (parts.length >= 2 && first.includes(' - ')) {
        const [artist, ...titleRest] = first.split(' - ');
        tracks.push({
          artist: artist.trim() || 'Unknown Artist',
          title: titleRest.join(' - ').trim(),
          album: second || '',
          durationSec: parseDurationToSeconds(third),
        });
      } else {
        tracks.push({
          title: first,
          artist: second || 'Unknown Artist',
          album: third || '',
          durationSec: parseDurationToSeconds(fourth),
        });
      }
      continue;
    }

    const sepMatch = cleaned.match(/^(.+?)\s+[–—-]\s+(.+)$/);
    if (sepMatch) {
      let title = sepMatch[2].trim();
      let durationSec: number | null = null;
      const durTail = title.match(/\((\d{1,2}:\d{2})\)$/);
      if (durTail) {
        durationSec = parseDurationToSeconds(durTail[1]);
        title = title.slice(0, title.length - durTail[0].length).trim();
      }
      tracks.push({
        artist: sepMatch[1].trim() || 'Unknown Artist',
        title,
        album: '',
        durationSec,
      });
    } else {
      tracks.push({
        title: cleaned,
        artist: 'Unknown Artist',
        album: '',
        durationSec: null,
      });
    }
  }

  return tracks;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function deduplicateTracks(tracks: Track[]): { unique: Track[]; removedCount: number } {
  const seen = new Set<string>();
  const unique: Track[] = [];
  let removedCount = 0;

  for (const track of tracks) {
    const key = `${track.artist.trim().toLowerCase()}::${track.title.trim().toLowerCase()}`;
    if (seen.has(key)) {
      removedCount++;
      continue;
    }
    seen.add(key);
    unique.push({
      ...track,
      trackNumber: unique.length + 1,
    });
  }

  return { unique, removedCount };
}

export function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  const safe = cleaned.replace(/^\.+/, '').slice(0, 140).trim();
  return safe || 'audio_track';
}

export function resolveUniqueFilename(baseName: string, ext: string, usedNames: Set<string>): string {
  const cleanBase = sanitizeFilename(baseName);
  const cleanExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp3';
  let candidate = `${cleanBase}.${cleanExt}`;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${cleanBase} (${counter}).${cleanExt}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}
