import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Heart,
  Info,
  Pause,
  Play,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { useVault } from '../../contexts/VaultContext';
import { searchAuthorizedTracksApi } from '../../services/api/musicVaultApi';
import type { AudioFormat, AudioSourceOption, QualityTier } from '../../types/music';
import {
  formatBytes,
  formatDuration,
  getAllowedOutputFormats,
} from '../../utils/audioQuality';
import { SafeArtwork } from '../common/SafeArtwork';

const QUALITY_TIERS: Array<{ id: QualityTier; label: string; desc: string }> = [
  { id: 'original_lossless', label: 'Original / Lossless', desc: 'Native FLAC/WAV when available' },
  { id: 'high', label: 'High Quality', desc: 'Up to 320 kbps or native best' },
  { id: 'medium', label: 'Medium Quality', desc: '192 kbps balanced file size' },
  { id: 'low', label: 'Low Quality', desc: '128 kbps compact storage' },
];

export function TrackDetailsDrawer() {
  const {
    selectedTrack,
    setSelectedTrack,
    playlists,
    selectTrackSource,
    updateTrackMatches,
    toggleFavorite,
    isFavorite,
    settings,
    ffmpegAvailable,
    enqueueDownload,
    preview,
    startPreview,
    togglePreviewPlayback,
    seekPreview,
  } = useVault();

  const [selectedQuality, setSelectedQuality] = useState<QualityTier>(settings.defaultQuality);
  const [selectedFormat, setSelectedFormat] = useState<AudioFormat>(settings.defaultFormat);
  const [altSearchQuery, setAltSearchQuery] = useState('');
  const [searchingAlt, setSearchingAlt] = useState(false);
  const [altSearchError, setAltSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedTrack) {
      setAltSearchQuery(`${selectedTrack.title} ${selectedTrack.artist}`);
      setAltSearchError(null);
      setSelectedQuality(settings.defaultQuality);
      setSelectedFormat(settings.defaultFormat);
    }
  }, [selectedTrack?.id, settings.defaultFormat, settings.defaultQuality]);

  if (!selectedTrack) return null;

  const activeSource: AudioSourceOption | undefined =
    selectedTrack.matchedSources.find((s) => s.id === selectedTrack.selectedSourceId) ??
    selectedTrack.matchedSources[0];

  const parentPlaylist = playlists.find((p) => p.id === selectedTrack.playlistId);
  const fav = isFavorite(selectedTrack.id);

  const allowedFormats = activeSource
    ? getAllowedOutputFormats(
        activeSource.sourceFormat,
        activeSource.isLossless,
        activeSource.bitrateKbps,
        selectedQuality
      ).map((opt) =>
        !ffmpegAvailable && !opt.isOriginal
          ? {
              ...opt,
              allowed: false,
              blockedReason: 'Format conversion requires the optional FFmpeg server.',
            }
          : opt
      )
    : [];

  const chosenFormatDescriptor =
    allowedFormats.find((f) => f.format === selectedFormat && f.allowed) ?? allowedFormats[0];

  const isPreviewingThis =
    preview.track?.id === selectedTrack.id && preview.source?.id === activeSource?.id;

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!altSearchQuery.trim()) return;
    setSearchingAlt(true);
    setAltSearchError(null);
    try {
      const results = await searchAuthorizedTracksApi({
        query: altSearchQuery,
        title: selectedTrack.title,
        artist: selectedTrack.artist,
        album: selectedTrack.album,
        durationSec: selectedTrack.durationSec,
      });

      const mergedMap = new Map<string, AudioSourceOption>();
      for (const s of [...results, ...selectedTrack.matchedSources]) {
        if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
      }
      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => b.confidenceScore - a.confidenceScore
      );

      const updated = {
        ...selectedTrack,
        matchedSources: merged,
        matchStatus: merged[0]?.confidenceLevel ?? 'none',
        matchConfidenceScore: merged[0]?.confidenceScore ?? 0,
        selectedSourceId: merged[0]?.id ?? selectedTrack.selectedSourceId,
      };

      if (selectedTrack.playlistId) {
        await updateTrackMatches(selectedTrack.playlistId, updated);
      } else {
        setSelectedTrack(updated);
      }
    } catch (err) {
      setAltSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearchingAlt(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Track details for ${selectedTrack.title}`}
    >
      <div className="w-full max-w-xl bg-white dark:bg-[#0B0F1C] border-l border-slate-200 dark:border-white/10 h-full overflow-y-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <SafeArtwork
              src={selectedTrack.artworkUrl || activeSource?.artworkUrl}
              alt={`${selectedTrack.title} cover art`}
              size="xl"
            />
            <div className="min-w-0">
              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white leading-tight">
                {selectedTrack.title}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {selectedTrack.artist}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{selectedTrack.album || 'Single'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatDuration(selectedTrack.durationSec)}
                </span>
                {selectedTrack.releaseYear && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{selectedTrack.releaseYear}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="capitalize">{selectedTrack.sourcePlatform.replace('_', ' ')}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleFavorite(selectedTrack)}
              aria-label={fav ? `Remove ${selectedTrack.title} from favorites` : `Add ${selectedTrack.title} to favorites`}
              className={`p-2 rounded-lg border transition-colors ${
                fav
                  ? 'border-violet-500/40 bg-violet-500/10 text-violet-400'
                  : 'border-slate-200 dark:border-white/10 text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTrack(null)}
              aria-label="Close track details"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Web Audio Preview Player (only when source permits preview) */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111728] border border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Volume2 className="w-4 h-4 text-violet-500" aria-hidden="true" />
              <span>Authorized Audio Preview</span>
            </div>
            {activeSource?.previewPermission ? (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {activeSource.providerName}
              </span>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Preview unavailable
              </span>
            )}
          </div>

          {activeSource?.previewPermission && activeSource.previewUrl ? (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    isPreviewingThis
                      ? togglePreviewPlayback()
                      : startPreview(selectedTrack, activeSource)
                  }
                  aria-label={
                    isPreviewingThis && preview.isPlaying ? 'Pause preview' : 'Play preview'
                  }
                  className="w-10 h-10 rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  {isPreviewingThis && preview.isPlaying ? (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, isPreviewingThis ? preview.duration : activeSource.durationSec || 20)}
                    value={isPreviewingThis ? preview.currentTime : 0}
                    onChange={(e) => isPreviewingThis && seekPreview(Number(e.target.value))}
                    aria-label="Preview playback position"
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                    <span>
                      {isPreviewingThis && preview.currentTime > 0
                        ? formatDuration(preview.currentTime)
                        : '0:00'}
                    </span>
                    <span>
                      {formatDuration(
                        isPreviewingThis ? preview.duration : activeSource.durationSec
                      )}
                    </span>
                  </div>
                </div>

                {/* Live Web Audio Analyser Bars */}
                <div className="flex items-end gap-0.5 h-7 px-1" aria-hidden="true">
                  {(isPreviewingThis ? preview.levels : [0.2, 0.3, 0.25, 0.4, 0.3, 0.2]).map(
                    (lvl, idx) => (
                      <div
                        key={idx}
                        className="w-1 rounded-sm bg-violet-500/80 transition-[height] duration-75"
                        style={{ height: `${Math.round(lvl * 26)}px` }}
                      />
                    )
                  )}
                </div>
              </div>
              {isPreviewingThis && preview.error && (
                <p className="text-xs text-amber-500">{preview.error}</p>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              No authorized preview stream is attached to this track. Search open catalogs below to locate a playable source.
            </p>
          )}
        </div>

        {/* Authorized Source Selection & Alternative Search */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Authorized Audio Sources ({selectedTrack.matchedSources.length})
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Match: {selectedTrack.matchConfidenceScore}% ({selectedTrack.matchStatus})
            </span>
          </div>

          <form onSubmit={handleManualSearch} className="flex gap-2">
            <label htmlFor="alt-source-query" className="sr-only">
              Search alternative open-catalog source
            </label>
            <input
              id="alt-source-query"
              type="text"
              value={altSearchQuery}
              onChange={(e) => setAltSearchQuery(e.target.value)}
              placeholder="Search alternative open-catalog source..."
              className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#111728] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              disabled={searchingAlt}
              className="px-3.5 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-white/10 text-white hover:bg-slate-800 dark:hover:bg-white/15 disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{searchingAlt ? 'Searching...' : 'Search'}</span>
            </button>
          </form>

          {altSearchError && <p className="text-xs text-red-400">{altSearchError}</p>}

          {selectedTrack.matchedSources.length === 0 ? (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] text-sm text-slate-500 dark:text-slate-400">
              No authorized open-catalog match found yet. Use the search bar above to query Internet Archive, Wikimedia Commons, or the Public Domain Vault.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/[0.08] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              {selectedTrack.matchedSources.map((src) => {
                const isSelected = activeSource?.id === src.id;
                return (
                  <div
                    key={src.id}
                    className={`p-3.5 transition-colors ${
                      isSelected
                        ? 'bg-violet-500/10'
                        : 'bg-white dark:bg-[#0F1422] hover:bg-slate-50 dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {src.title}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-violet-500 dark:text-violet-400 shrink-0">
                            {src.confidenceScore}%
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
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
                          <span>{src.isLossless ? 'Lossless' : 'Lossy'}</span>
                          {src.fileSizeBytes && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatBytes(src.fileSizeBytes)}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          License: {src.license}
                          {src.downloadPermission ? ' · Download permitted' : ' · Stream only'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {src.sourcePageUrl && (
                          <a
                            href={src.sourcePageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${src.providerName} source page`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedTrack.playlistId) {
                              selectTrackSource(selectedTrack.playlistId, selectedTrack.id, src.id);
                            } else {
                              setSelectedTrack({ ...selectedTrack, selectedSourceId: src.id });
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                            isSelected
                              ? 'bg-violet-600 text-white'
                              : 'border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Use Source'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audio Quality & Format Selection */}
        {activeSource && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Download Quality & Format
            </h3>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Quality Preference
              </span>
              <div className="grid grid-cols-2 gap-2">
                {QUALITY_TIERS.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedQuality(tier.id)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      selectedQuality === tier.id
                        ? 'border-violet-500 bg-violet-500/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{tier.label}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">{tier.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Output Format
              </span>
              <div className="flex flex-wrap gap-2">
                {allowedFormats.map((opt) => (
                  <button
                    key={opt.format}
                    type="button"
                    disabled={!opt.allowed}
                    title={opt.blockedReason || opt.explanation}
                    onClick={() => setSelectedFormat(opt.format)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      !opt.allowed
                        ? 'border-slate-200 dark:border-white/5 text-slate-400 dark:text-slate-600 cursor-not-allowed line-through'
                        : chosenFormatDescriptor?.format === opt.format
                          ? 'border-violet-500 bg-violet-600 text-white'
                          : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {chosenFormatDescriptor && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#111728] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-600 dark:text-slate-300">
                <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-medium text-slate-900 dark:text-white">
                    {chosenFormatDescriptor.isOriginal
                      ? 'Original Source Stream'
                      : 'FFmpeg Transcoded Output'}
                  </div>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    {chosenFormatDescriptor.explanation}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!activeSource.downloadPermission}
              onClick={() =>
                enqueueDownload({
                  track: selectedTrack,
                  source: activeSource,
                  targetFormat: chosenFormatDescriptor?.format ?? 'original',
                  targetQuality: selectedQuality,
                  playlistTitle: parentPlaylist?.title,
                  autoSaveFile: true,
                })
              }
              className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
            >
              {activeSource.downloadPermission ? (
                <>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>
                    Download {chosenFormatDescriptor?.label || activeSource.sourceFormat.toUpperCase()}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Streaming Only — Download Not Permitted</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
