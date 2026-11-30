import type { ProviderInfo } from '../../src/types/music';

export function getProviderInfos(): ProviderInfo[] {
  return [
    {
      id: 'internet_archive',
      name: 'Internet Archive Audio',
      category: 'open_catalog',
      availability: 'available',
      canImportPlaylist: true,
      canDownloadAudio: true,
      corsSupported: true,
      description:
        'Keyless public archive supporting collection URLs (archive.org/details/<id>) and open-catalog track search.',
      legalNote:
        'Respects item-level Creative Commons and Public Domain licensing. Restricted or borrow-only items are excluded.',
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
      description:
        'Free, keyless public media catalog with CORS support (origin=*) for classical recordings, field audio, and CC-licensed music.',
      legalNote:
        'All files carry explicit Creative Commons or Public Domain attribution metadata from Wikimedia Commons.',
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
      description:
        'Built-in CC0 1.0 Public Domain lossless audio studio collection working both offline and on static hosting.',
      legalNote: 'CC0 1.0 Public Domain dedication — unrestricted preview, conversion, and download.',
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
      description:
        'Enter song titles & artists directly, paste tracklists, or upload CSV, JSON, M3U, or text files to match against open catalogs.',
      legalNote: 'User-entered track metadata matched strictly against verified open audio sources.',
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
      description:
        'Public oEmbed retrieves playlist title & cover art when permitted. Full tracklists require manual paste or CSV/JSON import due to Spotify API restrictions.',
      legalNote:
        'Never bypasses DRM or extracts Spotify audio streams. Matched tracks are sourced from open catalogs.',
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
      description:
        'Apple Music playlists are protected by platform API restrictions without developer tokens. Paste tracklists or upload CSV/JSON files in Import Studio.',
      legalNote:
        'Apple Music streams are DRM-protected and are never bypassed or extracted.',
      urlExamples: ['https://music.apple.com/us/playlist/classical-essentials/pl.f4d106fed2bd41149aaacabb233eb5eb'],
    },
    {
      id: 'youtube_music',
      name: 'YouTube / YouTube Music',
      category: 'public_metadata_only',
      availability: 'metadata_only_restricted',
      canImportPlaylist: true,
      canDownloadAudio: false,
      corsSupported: false,
      description:
        'Public oEmbed retrieves playlist title & thumbnail when available. Full tracklists are imported via CSV/JSON/manual entry without private API keys.',
      legalNote:
        'Protected YouTube streams are never extracted or downloaded.',
      urlExamples: ['https://music.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'],
    },
  ];
}
