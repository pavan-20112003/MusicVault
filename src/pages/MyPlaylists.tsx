import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileDown,
  Heart,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { importPlaylistApi, matchTracksBatchApi } from '../services/api/musicVaultApi';
import { triggerBrowserFileSave } from '../services/downloads/downloadEngine';
import type { Playlist, Track } from '../types/music';
import { formatDuration } from '../utils/audioQuality';
import { sanitizeFilename } from '../utils/urlParser';

export function MyPlaylists() {
  const {
    playlists,
    updatePlaylist,
    deletePlaylist,
    setActiveTab,
    setSelectedTrack,
    toggleFavorite,
    isFavorite,
    enqueueDownload,
    enqueueBatchDownloads,
    startPreview,
    pushToast,
  } = useVault();

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    playlists[0]?.id ?? null
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'tracks'>('recent');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [matchingId, setMatchingId] = useState<string | null>(null);

  const filteredPlaylists = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = playlists.filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.owner.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.title.localeCompare(b.title);
      if (sortBy === 'tracks') return b.tracks.length - a.tracks.length;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [playlists, searchTerm, sortBy]);

  const activePlaylist =
    playlists.find((p) => p.id === selectedPlaylistId) ?? filteredPlaylists[0] ?? null;

  const handleRenameSubmit = async (pl: Playlist) => {
    const nextTitle = renameDraft.trim();
    if (nextTitle && nextTitle !== pl.title) {
      await updatePlaylist({ ...pl, title: nextTitle });
      pushToast('success', `Renamed playlist to "${nextTitle}".`);
    }
    setRenamingId(null);
  };

  const handleExportMetadata = (pl: Playlist) => {
    const payload = {
      exportedAt: new Date().toISOString(),
      title: pl.title,
      owner: pl.owner,
      sourcePlatform: pl.sourcePlatform,
      sourceUrl: pl.sourceUrl,
      tracks: pl.tracks.map((t) => ({
        trackNumber: t.trackNumber,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: t.durationSec,
        matchStatus: t.matchStatus,
        matchConfidenceScore: t.matchConfidenceScore,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBrowserFileSave(blob, `${sanitizeFilename(pl.title)}-metadata.json`);
    pushToast('success', `Exported metadata for "${pl.title}".`);
  };

  const handleRefreshPlaylist = async (pl: Playlist) => {
    if (!pl.sourceUrl && pl.sourcePlatform !== 'public_domain_vault') {
      pushToast('info', 'Manual playlists have no remote URL to refresh.');
      return;
    }
    setRefreshingId(pl.id);
    try {
      const result =
        pl.sourcePlatform === 'public_domain_vault'
          ? await importPlaylistApi({
              mode: 'public_domain_vault',
              collectionId: pl.externalId,
            })
          : await importPlaylistApi({ mode: 'url', url: pl.sourceUrl });

      const fresh = result.playlist;
      if (!fresh) {
        pushToast('info', result.notice?.message || 'Remote tracklist refresh is restricted for this platform.');
        return;
      }

      await updatePlaylist({
        ...pl,
        title: fresh.title,
        tracks: fresh.tracks.map((t) => ({ ...t, playlistId: pl.id })),
        trackCount: fresh.tracks.length,
        artworkUrl: fresh.artworkUrl || pl.artworkUrl,
      });
      pushToast('success', `Refreshed metadata for "${pl.title}".`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to refresh playlist.');
    } finally {
      setRefreshingId(null);
    }
  };

  const handleMatchAllInPlaylist = async (pl: Playlist) => {
    setMatchingId(pl.id);
    try {
      const matches = await matchTracksBatchApi(
        pl.tracks.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          durationSec: t.durationSec,
        }))
      );
      const mapById = new Map(matches.map((m) => [m.trackId, m]));
      const updatedTracks = pl.tracks.map((trk) => {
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
      await updatePlaylist({ ...pl, tracks: updatedTracks });
      pushToast('success', 'Track matching updated for playlist.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Matching failed.');
    } finally {
      setMatchingId(null);
    }
  };

  const handleDownloadPlaylist = async (pl: Playlist) => {
    const items = pl.tracks
      .map((t) => {
        const src =
          t.matchedSources.find((s) => s.id === t.selectedSourceId) ??
          t.matchedSources.find((s) => s.downloadPermission);
        return src ? { track: t, source: src } : null;
      })
      .filter((x): x is { track: Track; source: NonNullable<typeof x>['source'] } => Boolean(x));

    if (items.length === 0) {
      pushToast('warning', 'No tracks in this playlist have an authorized downloadable source yet.');
      return;
    }

    const count = await enqueueBatchDownloads({ items, playlistTitle: pl.title });
    if (count > 0) setActiveTab('queue');
  };

  if (playlists.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-12 text-center">
        <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
          Your MusicVault Library is Empty
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Import playlists from supported URLs, manual tracklists, or our CC0 open studio catalog to store and organize them locally.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('import')}
          className="mt-5 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
        >
          Import First Playlist
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Saved Playlists List */}
      <aside className="lg:col-span-4 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-white/[0.08] space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search saved playlists..."
              aria-label="Search saved playlists"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {filteredPlaylists.length} {filteredPlaylists.length === 1 ? 'playlist' : 'playlists'}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'recent' | 'name' | 'tracks')}
              aria-label="Sort playlists"
              className="px-2 py-1 rounded bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
            >
              <option value="recent">Recently updated</option>
              <option value="name">Name A–Z</option>
              <option value="tracks">Track count</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[640px] overflow-y-auto">
          {filteredPlaylists.map((pl) => {
            const isActive = activePlaylist?.id === pl.id;
            const eligible = pl.tracks.filter((t) =>
              t.matchedSources.some((s) => s.downloadPermission)
            ).length;

            return (
              <div
                key={pl.id}
                className={`p-3.5 transition-colors ${
                  isActive
                    ? 'bg-violet-500/10'
                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left"
                  >
                    <SafeArtwork src={pl.artworkUrl} alt={pl.title} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {pl.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                        {pl.tracks.length} {pl.tracks.length === 1 ? 'track' : 'tracks'} · {eligible} ready
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(pl)}
                    aria-label={`Delete playlist ${pl.title}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Column: Active Playlist Details & Track Actions */}
      {activePlaylist && (
        <section className="lg:col-span-8 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
          <div className="p-6 border-b border-slate-200 dark:border-white/[0.08] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <SafeArtwork
                  src={activePlaylist.artworkUrl}
                  alt={activePlaylist.title}
                  size="lg"
                />
                <div className="min-w-0">
                  {renamingId === activePlaylist.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        aria-label="New playlist title"
                        className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-violet-500 text-sm text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameSubmit(activePlaylist)}
                        aria-label="Save playlist name"
                        className="p-1.5 rounded-lg bg-violet-600 text-white"
                      >
                        <Check className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white truncate">
                        {activePlaylist.title}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(activePlaylist.id);
                          setRenameDraft(activePlaylist.title);
                        }}
                        aria-label={`Rename ${activePlaylist.title}`}
                        className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{activePlaylist.owner}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">
                      {activePlaylist.sourcePlatform.replace(/_/g, ' ')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activePlaylist.tracks.length}{' '}
                      {activePlaylist.tracks.length === 1 ? 'track' : 'tracks'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMatchAllInPlaylist(activePlaylist)}
                  disabled={matchingId === activePlaylist.id}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
                >
                  {matchingId === activePlaylist.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Match Sources</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRefreshPlaylist(activePlaylist)}
                  disabled={refreshingId === activePlaylist.id}
                  aria-label="Refresh playlist metadata"
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      refreshingId === activePlaylist.id ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleExportMetadata(activePlaylist)}
                  aria-label="Export playlist metadata JSON"
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPlaylist(activePlaylist)}
                  className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Eligible</span>
                </button>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {activePlaylist.tracks.map((trk) => {
              const chosen =
                trk.matchedSources.find((s) => s.id === trk.selectedSourceId) ??
                trk.matchedSources[0];
              const fav = isFavorite(trk.id);

              return (
                <div
                  key={trk.id}
                  className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-6 text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {trk.trackNumber}
                    </span>
                    <SafeArtwork
                      src={trk.artworkUrl || chosen?.artworkUrl}
                      alt={trk.title}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedTrack(trk)}
                        className="text-sm font-medium text-slate-900 dark:text-white hover:text-violet-500 truncate block text-left"
                      >
                        {trk.title}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
                        <span>{trk.artist}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDuration(trk.durationSec)}
                        </span>
                        {chosen && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono uppercase text-violet-600 dark:text-violet-400">
                              {chosen.sourceFormat}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {chosen?.previewPermission && (
                      <button
                        type="button"
                        onClick={() => startPreview(trk, chosen)}
                        aria-label={`Preview ${trk.title}`}
                        className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-violet-500 hover:bg-violet-500/10"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFavorite(trk)}
                      aria-label={fav ? `Unfavorite ${trk.title}` : `Favorite ${trk.title}`}
                      className={`p-2 rounded-lg ${
                        fav
                          ? 'text-violet-500'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={!chosen?.downloadPermission}
                      onClick={() =>
                        chosen &&
                        enqueueDownload({
                          track: trk,
                          source: chosen,
                          playlistTitle: activePlaylist.title,
                          autoSaveFile: true,
                        })
                      }
                      aria-label={`Download ${trk.title}`}
                      className="p-2 rounded-lg text-slate-500 dark:text-slate-300 hover:text-white hover:bg-violet-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Saved Playlist"
        message={`Are you sure you want to delete "${deleteTarget?.title}" from local storage? Downloaded audio files in Downloads will remain intact.`}
        confirmLabel="Delete Playlist"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deletePlaylist(deleteTarget.id);
            pushToast('info', `Deleted "${deleteTarget.title}".`);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
