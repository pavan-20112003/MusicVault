import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Loader2,
  Trash2,
} from 'lucide-react';
import { SafeArtwork } from '../components/common/SafeArtwork';
import { useVault } from '../contexts/VaultContext';
import { formatBytes } from '../utils/audioQuality';

export function Downloads() {
  const {
    downloads,
    playlists,
    saveCompletedFile,
    exportCompletedAsZip,
    removeDownload,
    setActiveTab,
  } = useVault();

  const completed = downloads.filter((d) => d.status === 'completed');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportingZip, setExportingZip] = useState(false);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleZipExport = async () => {
    const targetIds =
      selectedIds.size > 0 ? Array.from(selectedIds) : completed.map((c) => c.id);
    if (targetIds.length === 0) return;

    setExportingZip(true);
    try {
      const firstJob = completed.find((c) => c.id === targetIds[0]);
      const matchedPl = playlists.find((p) => p.id === firstJob?.playlistId);
      const archiveName =
        firstJob?.playlistTitle || matchedPl?.title || 'musicvault-collection';
      await exportCompletedAsZip(targetIds, archiveName, matchedPl);
    } finally {
      setExportingZip(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Completed Downloads & ZIP Export
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Save individual audio files or package multiple tracks with playlist metadata into a ZIP archive.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {completed.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectedIds.size === completed.length) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(completed.map((c) => c.id)));
                }
              }}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              {selectedIds.size === completed.length ? 'Deselect All' : 'Select All'}
            </button>
          )}

          <button
            type="button"
            disabled={completed.length === 0 || exportingZip}
            onClick={handleZipExport}
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium flex items-center gap-2 whitespace-nowrap"
          >
            {exportingZip ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              Export {selectedIds.size > 0 ? `${selectedIds.size} Selected` : 'All'} as ZIP
            </span>
          </button>
        </div>
      </section>

      {completed.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-12 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            No Completed Downloads Yet
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Download verified open-catalog tracks from your playlists or Track Explorer to archive them here.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className="mt-5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
          >
            Open Track Explorer
          </button>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-200 dark:divide-white/[0.06] overflow-hidden">
          {completed.map((job) => {
            const checked = selectedIds.has(job.id);
            return (
              <div
                key={job.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelect(job.id)}
                    aria-label={`Select ${job.filename} for ZIP export`}
                    className="accent-violet-600 rounded shrink-0"
                  />
                  <SafeArtwork src={job.artworkUrl} alt={job.title} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {job.filename}
                      </span>
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{job.sourceProviderName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono uppercase">
                        {job.targetFormat === 'original'
                          ? `${job.sourceFormat} (Original)`
                          : `${job.targetFormat} (${job.isTranscoded ? 'Converted' : 'Original'})`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatBytes(job.bytesTotal)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{job.license}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => saveCompletedFile(job.id)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeDownload(job.id)}
                    aria-label={`Delete ${job.filename} from history`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
