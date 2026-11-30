import React from 'react';
import { Download, Heart, Play } from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { formatDuration } from '../utils/audioQuality';

export function Favorites() {
  const {
    favorites,
    toggleFavorite,
    setSelectedTrack,
    startPreview,
    enqueueDownload,
    setActiveTab,
  } = useVault();

  if (favorites.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-12 text-center">
        <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
          No Favorite Tracks Yet
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Star tracks inside your playlists, Track Explorer, or Track Details panel to keep quick access here.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('explorer')}
          className="mt-5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
        >
          Discover Open Audio
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
          Saved Favorites
        </h2>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {favorites.length} track(s)
        </span>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
        {favorites.map((trk) => {
          const chosen =
            trk.matchedSources.find((s) => s.id === trk.selectedSourceId) ??
            trk.matchedSources[0];
          return (
            <div
              key={trk.id}
              className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <SafeArtwork
                  src={trk.artworkUrl || chosen?.artworkUrl}
                  alt={trk.title}
                  size="md"
                />
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedTrack(trk)}
                    className="text-sm font-medium text-slate-900 dark:text-white hover:text-violet-500 truncate block text-left"
                  >
                    {trk.title}
                  </button>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
                    <span>{trk.artist}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDuration(trk.durationSec)}
                    </span>
                    {chosen && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono uppercase">{chosen.sourceFormat}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {chosen?.previewPermission && (
                  <button
                    type="button"
                    onClick={() => startPreview(trk, chosen)}
                    aria-label={`Preview ${trk.title}`}
                    className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toggleFavorite(trk)}
                  aria-label={`Remove ${trk.title} from favorites`}
                  className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-violet-500"
                >
                  <Heart className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={!chosen?.downloadPermission}
                  onClick={() =>
                    chosen &&
                    enqueueDownload({
                      track: trk,
                      source: chosen,
                      autoSaveFile: true,
                    })
                  }
                  aria-label={`Download ${trk.title}`}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
