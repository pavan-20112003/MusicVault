import React, { useEffect, useState } from 'react';
import {
  Download,
  Heart,
  Loader2,
  Play,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { searchAuthorizedTracksApi } from '../services/api/musicVaultApi';
import type { AudioSourceOption, Track } from '../types/music';
import { formatBytes, formatDuration } from '../utils/audioQuality';

export function TrackExplorer() {
  const {
    setSelectedTrack,
    enqueueDownload,
    startPreview,
    toggleFavorite,
    isFavorite,
  } = useVault();

  const [query, setQuery] = useState('Nocturne');
  const [results, setResults] = useState<AudioSourceOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providerFilter, setProviderFilter] = useState<
    'all' | 'internet_archive' | 'wikimedia_commons' | 'public_domain_vault'
  >('all');

  const runSearch = async (searchStr: string) => {
    const clean = searchStr.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const sources = await searchAuthorizedTracksApi({
        query: clean,
        title: clean,
        artist: '',
      });
      setResults(sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch('Nocturne');
  }, []);

  const filtered = results.filter(
    (r) => providerFilter === 'all' || r.providerId === providerFilter
  );

  const toTrack = (src: AudioSourceOption, idx: number): Track => ({
    id: src.id,
    trackNumber: idx + 1,
    title: src.title,
    artist: src.artist,
    album: src.album,
    durationSec: src.durationSec,
    releaseYear: src.releaseYear,
    artworkUrl: src.artworkUrl,
    sourcePlatform: src.providerId,
    externalUrl: src.sourcePageUrl,
    matchStatus: src.confidenceLevel,
    matchConfidenceScore: src.confidenceScore,
    matchedSources: [src],
    selectedSourceId: src.id,
    addedAt: new Date().toISOString(),
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            Open Audio Catalog Explorer
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search verified Creative Commons and public domain audio across Internet Archive, Wikimedia Commons, and the Public Domain Vault — no API keys required.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search song title, composer, or ensemble..."
              aria-label="Search open audio catalogs"
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value as typeof providerFilter)}
            aria-label="Filter catalog provider"
            className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-700 dark:text-slate-200"
          >
            <option value="all">All open catalogs</option>
            <option value="public_domain_vault">Public Domain Vault</option>
            <option value="internet_archive">Internet Archive</option>
            <option value="wikimedia_commons">Wikimedia Commons</option>
          </select>

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Search</span>
          </button>
        </form>

        {error && <p className="text-sm text-red-400">{error}</p>}
      </section>

      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Authorized Catalog Results</span>
          <span className="font-mono tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'source' : 'sources'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-12 rounded-lg bg-slate-100 dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching authorized audio found for "{query}". Try a broader track title or composer name.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {filtered.map((src, idx) => {
              const trk = toTrack(src, idx);
              const fav = isFavorite(trk.id);

              return (
                <div
                  key={src.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <SafeArtwork src={src.artworkUrl} alt={src.title} size="md" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedTrack(trk)}
                        className="text-sm font-medium text-slate-900 dark:text-white hover:text-violet-500 truncate block text-left"
                      >
                        {src.title}
                      </button>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{src.artist}</span>
                        <span aria-hidden="true">·</span>
                        <span>{src.providerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono uppercase">{src.sourceFormat}</span>
                        {src.bitrateKbps && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{src.bitrateKbps} kbps</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDuration(src.durationSec)}
                        </span>
                        {src.fileSizeBytes && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatBytes(src.fileSizeBytes)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {src.license} · {src.isLossless ? 'Lossless Master' : 'Lossy Stream'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {src.previewPermission && (
                      <button
                        type="button"
                        onClick={() => startPreview(trk, src)}
                        aria-label={`Preview ${src.title}`}
                        className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFavorite(trk)}
                      aria-label={fav ? `Unfavorite ${src.title}` : `Favorite ${src.title}`}
                      className={`p-2 rounded-lg border border-slate-200 dark:border-white/10 ${
                        fav ? 'text-violet-500' : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedTrack(trk)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Quality</span>
                    </button>

                    <button
                      type="button"
                      disabled={!src.downloadPermission}
                      onClick={() =>
                        enqueueDownload({
                          track: trk,
                          source: src,
                          autoSaveFile: true,
                        })
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
