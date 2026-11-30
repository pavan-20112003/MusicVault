import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileText,
  Info,
  Link2,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import {
  importPlaylistApi,
  matchTracksBatchApi,
  validatePlaylistUrlApi,
} from '../services/api/musicVaultApi';
import type {
  PlatformId,
  Playlist,
  PlaylistValidationResult,
  PublicUrlImportNotice,
  Track,
} from '../types/music';
import { formatDuration } from '../utils/audioQuality';
import { deduplicateTracks } from '../utils/urlParser';

type ImportMode = 'url' | 'manual' | 'samples';
type SortField = 'order' | 'title' | 'artist' | 'album' | 'duration';

const SAMPLE_MANUAL_LIST = `Clara Vance Ensemble - Nocturne in Violet | Midnight Acoustic Studies | 0:18
Lumina String Quartet - Solstice Horizon | Open Conservatory Sessions | 0:16
Kieran Holt - Cobalt Harmonic | Analog Tape Oscillations | 0:20
Soren Lindqvist - Obsidian Prelude | Chamber Hall Transcriptions | 0:17`;

export function ImportPlaylist() {
  const {
    providers,
    settings,
    savePlaylist,
    pushToast,
    setSelectedTrack,
    enqueueBatchDownloads,
    setActiveTab,
  } = useVault();

  const [mode, setMode] = useState<ImportMode>('url');
  const [urlInput, setUrlInput] = useState('');
  const [overrideProvider, setOverrideProvider] = useState<PlatformId | 'auto'>('auto');
  const [validation, setValidation] = useState<PlaylistValidationResult | null>(null);

  const [manualTitle, setManualTitle] = useState('Imported Studio Mix');
  const [manualSourceMeta, setManualSourceMeta] = useState<{
    platform?: PlatformId;
    sourceUrl?: string;
    artworkUrl?: string;
  }>({});
  const [manualText, setManualText] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickArtist, setQuickArtist] = useState('');
  const [quickAlbum, setQuickAlbum] = useState('');
  const [quickDuration, setQuickDuration] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isImporting, setIsImporting] = useState(false);
  const [isMatching, setIsMatching] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [publicNotice, setPublicNotice] = useState<PublicUrlImportNotice | null>(null);

  const [stagedPlaylist, setStagedPlaylist] = useState<Playlist | null>(null);
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('order');
  const [savedFlag, setSavedFlag] = useState(false);

  const handleValidateUrl = async (value: string) => {
    setUrlInput(value);
    setImportError(null);
    setPublicNotice(null);
    if (!value.trim()) {
      setValidation(null);
      return;
    }
    try {
      const res = await validatePlaylistUrlApi(
        value,
        overrideProvider === 'auto' ? null : overrideProvider
      );
      setValidation(res);
    } catch {
      setValidation(null);
    }
  };

  const applyImportedPlaylist = (pl: Playlist) => {
    setStagedPlaylist(pl);
    setSelectedTrackIds(new Set(pl.tracks.map((t) => t.id)));
    setSavedFlag(false);
    setImportError(null);
    setPublicNotice(null);
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      setImportError('Please enter a playlist URL first.');
      return;
    }
    setIsImporting(true);
    setImportError(null);
    setPublicNotice(null);

    try {
      const result = await importPlaylistApi({
        mode: 'url',
        url: urlInput.trim(),
        overrideProvider: overrideProvider === 'auto' ? null : overrideProvider,
      });

      if (result.notice) {
        setPublicNotice(result.notice);
        setManualTitle(result.notice.playlistTitle);
        setManualSourceMeta({
          platform: result.notice.provider,
          sourceUrl: result.notice.normalizedUrl,
          artworkUrl: result.notice.artworkUrl,
        });
        setMode('manual');
        return;
      }

      if (result.playlist) {
        applyImportedPlaylist(result.playlist);
        pushToast(
          'success',
          `Imported "${result.playlist.title}" (${result.playlist.trackCount} ${result.playlist.trackCount === 1 ? 'track' : 'tracks'}).`
        );
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to import playlist URL.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleAddQuickSong = () => {
    const t = quickTitle.trim();
    const a = quickArtist.trim();
    if (!t) {
      pushToast('warning', 'Enter a song title before adding.');
      return;
    }
    const artistPart = a || 'Unknown Artist';
    const albumPart = quickAlbum.trim();
    const durPart = quickDuration.trim();
    const line =
      albumPart || durPart
        ? `${artistPart} - ${t} | ${albumPart} | ${durPart}`
        : `${artistPart} - ${t}`;

    setManualText((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
    setQuickTitle('');
    setQuickArtist('');
    setQuickAlbum('');
    setQuickDuration('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setManualText(text);
      if (!manualTitle.trim() || manualTitle === 'Imported Studio Mix') {
        setManualTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      pushToast('info', `Loaded "${file.name}" into tracklist editor.`);
    } catch {
      pushToast('error', 'Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) {
      setImportError(
        'Add at least one song using the Song Title & Artist fields, paste a tracklist, or upload a CSV/JSON file.'
      );
      return;
    }
    setIsImporting(true);
    setImportError(null);
    try {
      const result = await importPlaylistApi({
        mode: 'manual',
        title: manualTitle.trim() || 'Manual Tracklist',
        rawTracklist: manualText,
        sourcePlatform: manualSourceMeta.platform,
        sourceUrl: manualSourceMeta.sourceUrl,
        artworkUrl: manualSourceMeta.artworkUrl,
        autoDeduplicate: settings.autoDeduplicate,
        autoMatch: true,
      });
      if (result.playlist) {
        applyImportedPlaylist(result.playlist);
        pushToast(
          'success',
          `Imported and matched ${result.playlist.trackCount} ${result.playlist.trackCount === 1 ? 'track' : 'tracks'}.`
        );
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Could not parse tracklist.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportSampleCollection = async (collectionId: string) => {
    setIsImporting(true);
    setImportError(null);
    try {
      const result = await importPlaylistApi({
        mode: 'public_domain_vault',
        collectionId,
      });
      if (result.playlist) {
        applyImportedPlaylist(result.playlist);
        pushToast('success', `Loaded "${result.playlist.title}".`);
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to load sample collection.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleRunTrackMatching = async () => {
    if (!stagedPlaylist || stagedPlaylist.tracks.length === 0) return;
    setIsMatching(true);
    try {
      const matches = await matchTracksBatchApi(
        stagedPlaylist.tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          durationSec: t.durationSec,
        }))
      );

      const mapById = new Map(matches.map((m) => [m.trackId, m]));
      const updatedTracks = stagedPlaylist.tracks.map((trk) => {
        const m = mapById.get(trk.id);
        if (!m) return trk;
        return {
          ...trk,
          matchedSources: m.matchedSources,
          matchStatus: m.matchStatus,
          matchConfidenceScore: m.matchConfidenceScore,
          selectedSourceId: m.selectedSourceId,
        };
      });

      const downloadable = updatedTracks.filter((t) =>
        t.matchedSources.some((s) => s.downloadPermission)
      ).length;

      const updated: Playlist = {
        ...stagedPlaylist,
        tracks: updatedTracks,
        importStatus:
          downloadable === updatedTracks.length
            ? 'ready'
            : downloadable > 0
              ? 'partial'
              : 'metadata_only',
        updatedAt: new Date().toISOString(),
      };
      setStagedPlaylist(updated);
      if (savedFlag) {
        await savePlaylist(updated);
      }
      pushToast(
        'success',
        `Matched ${downloadable} of ${updatedTracks.length} tracks to open audio sources.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Track matching failed.');
    } finally {
      setIsMatching(false);
    }
  };

  const handleRemoveDuplicates = () => {
    if (!stagedPlaylist) return;
    const { unique, removedCount } = deduplicateTracks(stagedPlaylist.tracks);
    if (removedCount === 0) {
      pushToast('info', 'No duplicate tracks detected in this playlist.');
      return;
    }
    const updated: Playlist = {
      ...stagedPlaylist,
      tracks: unique,
      trackCount: unique.length,
      updatedAt: new Date().toISOString(),
    };
    setStagedPlaylist(updated);
    setSelectedTrackIds(new Set(unique.map((t) => t.id)));
    pushToast('success', `Removed ${removedCount} duplicate track(s).`);
  };

  const handleSaveSelectedPlaylist = async () => {
    if (!stagedPlaylist) return;
    const keptTracks = stagedPlaylist.tracks
      .filter((t) => selectedTrackIds.has(t.id))
      .map((t, idx) => ({ ...t, trackNumber: idx + 1 }));

    if (keptTracks.length === 0) {
      pushToast('warning', 'Select at least one track before saving the playlist.');
      return;
    }

    const toSave: Playlist = {
      ...stagedPlaylist,
      tracks: keptTracks,
      trackCount: keptTracks.length,
      updatedAt: new Date().toISOString(),
    };
    await savePlaylist(toSave);
    setStagedPlaylist(toSave);
    setSavedFlag(true);
    pushToast(
      'success',
      `Saved "${toSave.title}" (${toSave.trackCount} ${toSave.trackCount === 1 ? 'track' : 'tracks'}) to My Playlists.`
    );
  };

  const handleQueueEligible = async () => {
    if (!stagedPlaylist) return;
    const items = stagedPlaylist.tracks
      .filter((t) => selectedTrackIds.has(t.id))
      .map((t) => {
        const src =
          t.matchedSources.find((s) => s.id === t.selectedSourceId) ??
          t.matchedSources.find((s) => s.downloadPermission);
        return src ? { track: t, source: src } : null;
      })
      .filter(
        (x): x is { track: Track; source: NonNullable<typeof x>['source'] } => Boolean(x)
      );

    if (items.length === 0) {
      pushToast(
        'warning',
        'No selected tracks have an authorized downloadable source yet.'
      );
      return;
    }

    const count = await enqueueBatchDownloads({
      items,
      playlistTitle: stagedPlaylist.title,
    });
    if (count > 0) {
      setActiveTab('queue');
    }
  };

  const displayedTracks = useMemo(() => {
    if (!stagedPlaylist) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = stagedPlaylist.tracks.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'artist') return a.artist.localeCompare(b.artist);
      if (sortBy === 'album') return a.album.localeCompare(b.album);
      if (sortBy === 'duration') return (a.durationSec ?? 0) - (b.durationSec ?? 0);
      return a.trackNumber - b.trackNumber;
    });
    return sorted;
  }, [stagedPlaylist, searchQuery, sortBy]);

  const toggleTrackSelection = (id: string) => {
    setSelectedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected =
    Boolean(stagedPlaylist) &&
    stagedPlaylist!.tracks.length > 0 &&
    selectedTrackIds.size === stagedPlaylist!.tracks.length;

  return (
    <div className="space-y-6">
      {/* Import Studio Input Card */}
      <section className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              Playlist Import Studio
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Completely free, zero-API-key importing via public archives, file upload (CSV/JSON), or manual song entry.
            </p>
          </div>

          <div
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#080B14] border border-slate-200 dark:border-white/[0.08] self-start"
            role="tablist"
            aria-label="Import method"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'url'}
              onClick={() => {
                setMode('url');
                setImportError(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'url'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Playlist URL
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              onClick={() => {
                setMode('manual');
                setImportError(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'manual'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Manual / CSV / JSON
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'samples'}
              onClick={() => {
                setMode('samples');
                setImportError(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'samples'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Public Samples
            </button>
          </div>
        </div>

        {mode === 'url' && (
          <form onSubmit={handleImportUrl} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-8">
                <label htmlFor="playlist-url-input" className="sr-only">
                  Playlist URL
                </label>
                <input
                  id="playlist-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => handleValidateUrl(e.target.value)}
                  placeholder="https://archive.org/details/..., Wikimedia Commons Category, or Spotify/Apple/YouTube URL"
                  className="w-full px-4 py-2.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="platform-override-select" className="sr-only">
                  Platform selector
                </label>
                <select
                  id="platform-override-select"
                  value={overrideProvider}
                  onChange={(e) => setOverrideProvider(e.target.value as PlatformId | 'auto')}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="auto">Auto-detect</option>
                  <option value="internet_archive">Internet Archive</option>
                  <option value="wikimedia_commons">Wikimedia Commons</option>
                  <option value="spotify">Spotify</option>
                  <option value="apple_music">Apple Music</option>
                  <option value="youtube_music">YouTube Music</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isImporting}
                  className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {isImporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isImporting ? 'Importing...' : 'Import'}</span>
                </button>
              </div>
            </div>

            {validation && (
              <p
                className={`text-xs ${
                  validation.valid
                    ? validation.tracksAccessiblePublicly
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-blue-600 dark:text-blue-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {validation.message}
              </p>
            )}
          </form>
        )}

        {mode === 'manual' && (
          <form onSubmit={handleImportManual} className="space-y-5">
            {publicNotice && (
              <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-3">
                <SafeArtwork
                  src={publicNotice.artworkUrl}
                  alt={publicNotice.playlistTitle}
                  size="md"
                />
                <div className="min-w-0 text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {publicNotice.playlistTitle} · {publicNotice.owner}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {publicNotice.message}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-6">
                <label
                  htmlFor="manual-playlist-title"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Playlist Name
                </label>
                <input
                  id="manual-playlist-title"
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="md:col-span-6 flex flex-wrap items-center gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,.txt,.m3u,.m3u8"
                  onChange={handleFileUpload}
                  className="sr-only"
                  aria-label="Upload CSV, JSON, or M3U tracklist file"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload CSV / JSON / M3U</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManualText(SAMPLE_MANUAL_LIST)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Fill Sample Tracklist
                </button>
              </div>
            </div>

            {/* Clean Structured Song Title + Artist Entry */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Add Song Manually
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-4">
                  <label htmlFor="quick-song-title" className="sr-only">
                    Song Title
                  </label>
                  <input
                    id="quick-song-title"
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Song title (required)"
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="quick-song-artist" className="sr-only">
                    Artist
                  </label>
                  <input
                    id="quick-song-artist"
                    type="text"
                    value={quickArtist}
                    onChange={(e) => setQuickArtist(e.target.value)}
                    placeholder="Artist"
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="quick-song-album" className="sr-only">
                    Album (optional)
                  </label>
                  <input
                    id="quick-song-album"
                    type="text"
                    value={quickAlbum}
                    onChange={(e) => setQuickAlbum(e.target.value)}
                    placeholder="Album (opt.)"
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="quick-song-duration" className="sr-only">
                    Duration (optional)
                  </label>
                  <input
                    id="quick-song-duration"
                    type="text"
                    value={quickDuration}
                    onChange={(e) => setQuickDuration(e.target.value)}
                    placeholder="3:20"
                    className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddQuickSong}
                    className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Song</span>
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-tracklist-textarea"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Tracklist Buffer (Artist - Title lines, CSV, JSON, or M3U)
              </label>
              <textarea
                id="manual-tracklist-textarea"
                rows={5}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={'1. Clara Vance Ensemble - Nocturne in Violet (0:18)\n2. Lumina String Quartet - Solstice Horizon'}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={isImporting}
                className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium flex items-center gap-2"
              >
                {isImporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isImporting ? 'Parsing & Matching...' : 'Import & Match Tracks'}</span>
              </button>
            </div>
          </form>
        )}

        {mode === 'samples' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/[0.08] flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Midnight Acoustic Vault (CC0)
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Public-domain lossless tracks ready for preview, format inspection, and ZIP export with zero API keys.
                </p>
              </div>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => handleImportSampleCollection('midnight-studio-sessions')}
                className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
              >
                Load Lossless CC0 Collection
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/[0.08] flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Internet Archive Live Item
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Import directly from an open-access Internet Archive audio collection URL without authentication.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('url');
                  handleValidateUrl('https://archive.org/details/gd77-05-08.sbd.hicks.4982.sbeok.shnf');
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Use Archive.org Example URL
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/[0.08] flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Wikimedia Commons Category
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Import open-licensed classical recordings directly from Wikimedia Commons public categories.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('url');
                  handleValidateUrl(
                    'https://commons.wikimedia.org/wiki/Category:Audio_files_of_classical_music'
                  );
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Use Wikimedia Example URL
              </button>
            </div>
          </div>
        )}

        {importError && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-sm">
            <Info className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-red-600 dark:text-red-300">{importError}</p>
          </div>
        )}
      </section>

      {/* Source Availability Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {providers
          .filter((p) => p.id !== 'manual')
          .map((p) => (
            <div
              key={p.id}
              className="p-3.5 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] text-xs"
            >
              <div className="font-medium text-slate-900 dark:text-white">{p.name}</div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {p.availability === 'available'
                  ? 'Open catalog · Direct audio'
                  : 'URL metadata · Manual tracklist'}
              </div>
            </div>
          ))}
      </section>

      {/* Staged Imported Playlist Inspection & Track Matching */}
      {stagedPlaylist && (
        <section className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
          <div className="p-6 border-b border-slate-200 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <SafeArtwork src={stagedPlaylist.artworkUrl} alt={stagedPlaylist.title} size="lg" />
              <div className="min-w-0">
                <h3 className="text-xl font-display font-bold text-slate-900 dark:text-white truncate">
                  {stagedPlaylist.title}
                </h3>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                  <span>{stagedPlaylist.owner}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">
                    {stagedPlaylist.sourcePlatform.replace(/_/g, ' ')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {stagedPlaylist.tracks.length}{' '}
                    {stagedPlaylist.tracks.length === 1 ? 'track' : 'tracks'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Status: {stagedPlaylist.importStatus.replace('_', ' ')}</span>
                </div>
                {stagedPlaylist.importNote && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
                    {stagedPlaylist.importNote}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleRunTrackMatching}
                disabled={isMatching}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                {isMatching ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isMatching ? 'Matching...' : 'Match Open Catalogs'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveSelectedPlaylist}
                className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                {savedFlag ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{savedFlag ? 'Saved' : 'Save Playlist'}</span>
              </button>

              <button
                type="button"
                onClick={handleQueueEligible}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Queue Eligible</span>
              </button>
            </div>
          </div>

          <div className="px-6 py-3.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F1C]/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-[220px]">
              <div className="relative flex-1 max-w-sm">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter imported tracks..."
                  aria-label="Filter imported tracks"
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <label htmlFor="import-sort-select" className="sr-only">
                Sort tracks
              </label>
              <select
                id="import-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortField)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="order">Original order</option>
                <option value="title">Sort by Title</option>
                <option value="artist">Sort by Artist</option>
                <option value="album">Sort by Album</option>
                <option value="duration">Sort by Duration</option>
              </select>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <button
                type="button"
                onClick={handleRemoveDuplicates}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove Duplicates</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (allSelected) setSelectedTrackIds(new Set());
                  else setSelectedTrackIds(new Set(stagedPlaylist.tracks.map((t) => t.id)));
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                {allSelected ? 'Deselect All' : 'Select All'} ({selectedTrackIds.size})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-2 w-10">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="py-3 px-2 w-10 font-mono">#</th>
                  <th className="py-3 px-3">Track</th>
                  <th className="py-3 px-3 hidden md:table-cell">Album</th>
                  <th className="py-3 px-3">Match & Format</th>
                  <th className="py-3 px-3 text-right font-mono">Time</th>
                  <th className="py-3 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] text-sm">
                {displayedTracks.map((trk) => {
                  const chosen =
                    trk.matchedSources.find((s) => s.id === trk.selectedSourceId) ??
                    trk.matchedSources[0];
                  const isChecked = selectedTrackIds.has(trk.id);

                  return (
                    <tr
                      key={trk.id}
                      className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-2.5 pl-6 pr-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleTrackSelection(trk.id)}
                          aria-label={`Select ${trk.title}`}
                          className="accent-violet-600 rounded"
                        />
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {trk.trackNumber}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeArtwork
                            src={trk.artworkUrl || chosen?.artworkUrl}
                            alt={trk.title}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white truncate max-w-[260px]">
                              {trk.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                              {trk.artist}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 hidden md:table-cell text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                        {trk.album || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {chosen ? (
                          <div>
                            <span
                              className={
                                trk.matchStatus === 'exact'
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : trk.matchStatus === 'high'
                                    ? 'text-blue-600 dark:text-blue-400 font-medium'
                                    : 'text-amber-600 dark:text-amber-400 font-medium'
                              }
                            >
                              {trk.matchStatus === 'exact'
                                ? 'Exact match'
                                : trk.matchStatus === 'high'
                                  ? 'High confidence'
                                  : 'Possible match'}{' '}
                              ({trk.matchConfidenceScore}%)
                            </span>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {chosen.sourceFormat.toUpperCase()}
                              {chosen.bitrateKbps ? ` · ${chosen.bitrateKbps} kbps` : ''} ·{' '}
                              {chosen.downloadPermission ? 'Downloadable' : 'Unavailable'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            Unavailable in open catalogs
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {formatDuration(trk.durationSec)}
                      </td>
                      <td className="py-2.5 pl-3 pr-6 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedTrack(trk)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
