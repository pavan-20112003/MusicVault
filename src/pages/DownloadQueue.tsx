import React from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { formatBytes, formatSpeed } from '../utils/audioQuality';

export function DownloadQueue() {
  const {
    downloads,
    settings,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    removeDownload,
    setActiveTab,
  } = useVault();

  const queueJobs = downloads.filter((d) => d.status !== 'completed');
  const activeCount = downloads.filter((d) => d.status === 'downloading').length;

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Transfer Queue
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Active: {activeCount} / {settings.maxConcurrentDownloads} concurrent slots ·{' '}
            {queueJobs.length} queued/pending/paused/failed
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('downloads')}
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 self-start sm:self-auto"
        >
          View Completed Downloads
        </button>
      </section>

      {queueJobs.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-12 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Download Queue is Empty
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Queued audio transfers, paused streams, and retryable jobs appear here in real time.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className="mt-5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
          >
            Browse Open Catalogs
          </button>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06] overflow-hidden">
          {queueJobs.map((job) => (
            <div key={job.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <SafeArtwork src={job.artworkUrl} alt={job.title} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {job.filename}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span>{job.sourceProviderName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono uppercase">
                        {job.targetFormat === 'original' ? job.sourceFormat : job.targetFormat}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize font-medium">{job.status}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {job.status === 'downloading' && job.canResume && (
                    <button
                      type="button"
                      onClick={() => pauseDownload(job.id)}
                      aria-label={`Pause ${job.title}`}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1"
                    >
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </button>
                  )}

                  {job.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => resumeDownload(job.id)}
                      aria-label={`Resume ${job.title}`}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Resume</span>
                    </button>
                  )}

                  {(job.status === 'failed' || job.status === 'cancelled') && (
                    <button
                      type="button"
                      onClick={() => retryDownload(job.id)}
                      aria-label={`Retry ${job.title}`}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}

                  {(job.status === 'downloading' ||
                    job.status === 'pending' ||
                    job.status === 'paused') && (
                    <button
                      type="button"
                      onClick={() => cancelDownload(job.id)}
                      aria-label={`Cancel ${job.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-500/10"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => removeDownload(job.id)}
                    aria-label={`Remove ${job.title} from queue`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Real Byte & Progress Bar */}
              <div className="space-y-1.5">
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-150 ${
                      job.status === 'failed'
                        ? 'bg-red-500'
                        : job.status === 'paused'
                          ? 'bg-amber-500'
                          : 'bg-violet-500'
                    }`}
                    style={{ width: `${job.progressPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {formatBytes(job.bytesLoaded)}
                    {job.bytesTotal ? ` / ${formatBytes(job.bytesTotal)}` : ''} ({job.progressPct}%)
                  </span>
                  <span>
                    {job.status === 'downloading' && job.speedBytesPerSec > 0
                      ? formatSpeed(job.speedBytesPerSec)
                      : job.isTranscoded
                        ? 'FFmpeg stream'
                        : job.canResume
                          ? 'Range resume supported'
                          : ''}
                  </span>
                </div>
                {job.errorMessage && (
                  <p className="text-xs text-red-400">{job.errorMessage}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
