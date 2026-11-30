import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  HardDrive,
  Info,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useVault } from '../contexts/VaultContext';
import { estimateStorageUsage } from '../services/storage/indexedDb';
import type { AudioFormat, QualityTier } from '../types/music';
import { formatBytes } from '../utils/audioQuality';

export function Settings() {
  const {
    settings,
    updateSettings,
    providers,
    backendAvailable,
    ffmpegAvailable,
    refreshProviders,
    clearAllData,
    playlists,
    downloads,
  } = useVault();

  const [storageInfo, setStorageInfo] = useState<{
    usedBytes: number | null;
    quotaBytes: number | null;
  }>({ usedBytes: null, quotaBytes: null });
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    estimateStorageUsage().then(setStorageInfo);
  }, [playlists.length, downloads.length]);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Audio & Download Preferences */}
      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-6 space-y-5">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Audio & Download Preferences
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configure default formats, conversion targets, and concurrency limits. Lossy sources are never upsampled to lossless.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="default-format-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Output Format
            </label>
            <select
              id="default-format-select"
              value={settings.defaultFormat}
              onChange={(e) =>
                updateSettings({ defaultFormat: e.target.value as AudioFormat })
              }
              className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            >
              <option value="original">Original source format (Recommended)</option>
              <option value="flac">FLAC (only when source is lossless)</option>
              <option value="wav">WAV (only when source is lossless)</option>
              <option value="mp3">MP3</option>
              <option value="ogg">OGG Vorbis</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="default-quality-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Default Quality Preference
            </label>
            <select
              id="default-quality-select"
              value={settings.defaultQuality}
              onChange={(e) =>
                updateSettings({ defaultQuality: e.target.value as QualityTier })
              }
              className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
            >
              <option value="original_lossless">Original / Lossless</option>
              <option value="high">High Quality (320 kbps / Best Native)</option>
              <option value="medium">Medium Quality (192 kbps)</option>
              <option value="low">Low Quality (128 kbps)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="concurrent-downloads-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Maximum Concurrent Downloads
            </label>
            <select
              id="concurrent-downloads-select"
              value={settings.maxConcurrentDownloads}
              onChange={(e) =>
                updateSettings({ maxConcurrentDownloads: Number(e.target.value) })
              }
              className="w-full px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white font-mono"
            >
              <option value={1}>1 concurrent transfer</option>
              <option value={2}>2 concurrent transfers</option>
              <option value={3}>3 concurrent transfers</option>
              <option value={4}>4 concurrent transfers</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="theme-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Theme
              </label>
              <select
                id="theme-select"
                value={settings.theme}
                onChange={(e) =>
                  updateSettings({ theme: e.target.value as 'dark' | 'light' })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              >
                <option value="dark">Midnight Dark</option>
                <option value="light">Studio Light</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="accent-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Accent
              </label>
              <select
                id="accent-select"
                value={settings.accentColor}
                onChange={(e) =>
                  updateSettings({ accentColor: e.target.value as 'violet' | 'blue' })
                }
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#080B14] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white"
              >
                <option value="violet">Electric Violet</option>
                <option value="blue">Cobalt Blue</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Automatic Duplicate Detection
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Deduplicate matching artist + title entries during manual playlist import.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoDeduplicate}
              onChange={(e) => updateSettings({ autoDeduplicate: e.target.checked })}
              className="w-4 h-4 accent-violet-600 rounded"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Include Metadata Manifest in ZIP Archives
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Include playlist-metadata.json and playlist.m3u when bundling multi-track downloads.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.includeMetadataInZip}
              onChange={(e) => updateSettings({ includeMetadataInZip: e.target.checked })}
              className="w-4 h-4 accent-violet-600 rounded"
            />
          </label>
        </div>
      </section>

      {/* Music Source Availability (Zero API keys required) */}
      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Music Source Availability
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              No API keys or developer accounts required. Mode:{' '}
              <span className="font-mono">
                {backendAvailable
                  ? ffmpegAvailable
                    ? 'Full-stack (FFmpeg conversion active)'
                    : 'Full-stack (Original format)'
                  : 'Static Browser Mode (Direct public catalogs)'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={refreshProviders}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
          {providers.map((p) => (
            <div key={p.id} className="px-6 py-4 space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {p.availability === 'available' || p.availability === 'local_input' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <Info className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
                  )}
                  <span className="text-sm font-medium text-slate-900 dark:text-white">
                    {p.name}
                  </span>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {p.availability === 'available'
                    ? 'Public Open Catalog'
                    : p.availability === 'local_input'
                      ? 'Local Importer'
                      : 'Restricted Platform (Manual Fallback)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{p.description}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-500">{p.legalNote}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Browser Download Location, Privacy & Local Storage */}
      <section className="rounded-xl bg-white dark:bg-[#0F1422] border border-slate-200 dark:border-white/[0.08] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <HardDrive className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Storage & Download Location
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Saved playlists, favorites, and downloaded audio files are stored locally in your browser&apos;s IndexedDB. Files exported via &ldquo;Save File&rdquo; or &ldquo;Export ZIP&rdquo; are written directly to your browser&apos;s configured Downloads folder.
            </p>
            <div className="pt-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              IndexedDB usage:{' '}
              {storageInfo.usedBytes !== null ? formatBytes(storageInfo.usedBytes) : 'Unknown'}
              {storageInfo.quotaBytes !== null
                ? ` / ${formatBytes(storageInfo.quotaBytes)} quota`
                : ''}
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-violet-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong className="text-slate-800 dark:text-slate-200 font-medium">
              Zero Credentials & Local Privacy:
            </strong>{' '}
            MusicVault never requests account logins, OAuth tokens, or API keys. Only public search queries and open archive URLs are contacted when looking up authorized tracks.
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Clear all locally cached playlists, favorites, and download buffers.
          </div>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="px-3.5 py-2 rounded-lg bg-red-600/10 border border-red-500/30 text-red-500 hover:bg-red-600 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear Application Data</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear All Local Application Data"
        message="This will permanently delete all saved playlists, favorites, download history, and cached audio files in IndexedDB. This action cannot be undone."
        confirmLabel="Clear Everything"
        destructive
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={async () => {
          await clearAllData();
          setConfirmClearOpen(false);
        }}
      />
    </div>
  );
}
