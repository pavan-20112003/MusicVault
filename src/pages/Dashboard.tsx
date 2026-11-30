import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Disc3,
  Download,
  Library,
  Link2,
  ListOrdered,
  Sparkles,
} from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { importPlaylistApi } from '../services/api/musicVaultApi';
import { formatBytes, formatDuration } from '../utils/audioQuality';

export function Dashboard() {
  const {
    playlists,
    downloads,
    setActiveTab,
    savePlaylist,
    pushToast,
    setSelectedTrack,
    saveCompletedFile,
    isBootstrapped,
  } = useVault();

  const [loadingSample, setLoadingSample] = useState(false);

  const totalPlaylists = playlists.length;
  const totalTracks = playlists.reduce((sum, p) => sum + p.tracks.length, 0);
  const authorizedTracks = playlists.reduce(
    (sum, p) =>
      sum +
      p.tracks.filter((t) => t.matchedSources.some((s) => s.downloadPermission)).length,
    0
  );
  const completedDownloads = downloads.filter((d) => d.status === 'completed');
  const activeQueue = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'pending' || d.status === 'paused'
  );

  const recentPlaylists = playlists.slice(0, 4);
  const recentCompleted = completedDownloads.slice(0, 5);

  const handleLoadPublicDomainSample = async () => {
    setLoadingSample(true);
    try {
      const result = await importPlaylistApi({
        mode: 'public_domain_vault',
        collectionId: 'midnight-studio-sessions',
      });
      if (result.playlist) {
        await savePlaylist(result.playlist);
        pushToast(
          'success',
          `Loaded "${result.playlist.title}" (${result.playlist.trackCount} lossless CC0 tracks).`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to load sample collection.');
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Studio Focal Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-[#0F1422]">
        <img
          src="/src/assets/images/vault_studio_banner_1796038733404.jpg"
          alt="MusicVault audio mastering studio"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#080B14] via-[#080B14]/90 to-[#080B14]/55"
          aria-hidden="true"
        />
        <div className="relative z-10 p-6 sm:p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight text-balance">
              Import playlists, verify open audio sources, and archive in true quality.
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Paste links from Spotify, Apple Music, YouTube Music, Internet Archive, or Wikimedia Commons.
              MusicVault matches tracks strictly against authorized catalogs and inspects real audio formats before download.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2"
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>Import Playlist</span>
            </button>
            <button
              type="button"
              onClick={handleLoadPublicDomainSample}
              disabled={loadingSample}
              className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 disabled:opacity-60"
            >
              <Disc3 className="w-4 h-4" aria-hidden="true" />
              <span>{loadingSample ? 'Loading Sample...' : 'Load CC0 Sample Vault'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Metrics Strip (Real IndexedDB Counts) */}
      <section aria-label="Library summary">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Imported Playlists
            </div>
            <div className="mt-2 text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {isBootstrapped ? totalPlaylists : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Stored locally in IndexedDB
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Tracks Imported
            </div>
            <div className="mt-2 text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {isBootstrapped ? totalTracks : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Across all saved collections
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Authorized Download Sources
            </div>
            <div className="mt-2 text-3xl font-display font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">
              {isBootstrapped ? authorizedTracks : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Verified open-catalog matches
            </div>
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Completed Downloads
            </div>
            <div className="mt-2 text-3xl font-display font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {isBootstrapped ? completedDownloads.length : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {activeQueue.length > 0
                ? `${activeQueue.length} active or queued`
                : 'Queue idle'}
            </div>
          </div>
        </div>
      </section>

      {/* Two-Column Overview: Recent Playlists + Queue / Recent Downloads */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Playlists */}
        <section className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Library className="w-4 h-4 text-violet-500" aria-hidden="true" />
              <span>Recent Playlists</span>
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('playlists')}
              className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-1"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentPlaylists.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No playlists saved yet. Import a playlist URL, paste a tracklist, or load the CC0 sample vault above.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="mt-4 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors"
              >
                Go to Import Studio
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
              {recentPlaylists.map((pl) => {
                const eligibleCount = pl.tracks.filter((t) =>
                  t.matchedSources.some((s) => s.downloadPermission)
                ).length;
                return (
                  <div
                    key={pl.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <SafeArtwork src={pl.artworkUrl} alt={pl.title} size="md" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {pl.title}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                          <span className="capitalize">{pl.sourcePlatform.replace(/_/g, ' ')}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {pl.trackCount} {pl.trackCount === 1 ? 'track' : 'tracks'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-violet-600 dark:text-violet-400">
                            {eligibleCount} downloadable
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (pl.tracks[0]) setSelectedTrack(pl.tracks[0]);
                        setActiveTab('playlists');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
                    >
                      Open
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Queue Status & Recent Downloads */}
        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ListOrdered className="w-4 h-4 text-blue-500" aria-hidden="true" />
                <span>Download Queue</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Manage queue
              </button>
            </div>

            {activeQueue.length === 0 ? (
              <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                No active transfers. Select matched tracks in a playlist or Track Explorer to queue downloads.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {activeQueue.slice(0, 3).map((job) => (
                  <div key={job.id} className="px-5 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-white truncate">
                        {job.title}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {job.progressPct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-violet-500 transition-[width] duration-150"
                        style={{ width: `${job.progressPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                <span>Recently Downloaded</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('downloads')}
                className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
              >
                All downloads
              </button>
            </div>

            {recentCompleted.length === 0 ? (
              <div className="p-5 text-sm text-slate-500 dark:text-slate-400">
                Completed downloads will appear here with format details and instant file saving.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {recentCompleted.map((job) => (
                  <div
                    key={job.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {job.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                        {job.targetFormat === 'original'
                          ? job.sourceFormat.toUpperCase()
                          : job.targetFormat.toUpperCase()}{' '}
                        · {formatBytes(job.bytesTotal)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => saveCompletedFile(job.id)}
                      aria-label={`Save ${job.filename} to device`}
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 shrink-0"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
