import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AppSettings,
  AudioFormat,
  AudioSourceOption,
  DownloadJob,
  PlatformId,
  Playlist,
  ProviderInfo,
  QualityTier,
  Track,
  WorkspaceTab,
} from '../types/music';
import {
  createDownloadJobApi,
  fetchHealth,
  fetchProviders,
} from '../services/api/musicVaultApi';
import {
  buildZipArchiveFromDownloads,
  executeStreamingDownload,
  triggerBrowserFileSave,
} from '../services/downloads/downloadEngine';
import {
  clearAllIndexedDbData,
  DEFAULT_SETTINGS,
  deleteDownloadJobFromDb,
  deletePlaylistFromDb,
  getAllDownloads,
  getAllFavorites,
  getAllPlaylists,
  getDownloadBlobFromDb,
  getSettingsFromDb,
  removeFavoriteTrackFromDb,
  saveDownloadBlobToDb,
  saveDownloadJobToDb,
  saveFavoriteTrackToDb,
  savePlaylistToDb,
  saveSettingsToDb,
} from '../services/storage/indexedDb';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export interface PreviewState {
  track: Track | null;
  source: AudioSourceOption | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
  levels: number[];
}

interface VaultContextValue {
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
  playlists: Playlist[];
  favorites: Track[];
  downloads: DownloadJob[];
  settings: AppSettings;
  providers: ProviderInfo[];
  backendAvailable: boolean;
  ffmpegAvailable: boolean;
  isBootstrapped: boolean;
  selectedTrack: Track | null;
  setSelectedTrack: (track: Track | null) => void;
  preview: PreviewState;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (type: ToastMessage['type'], text: string) => void;
  savePlaylist: (playlist: Playlist) => Promise<void>;
  updatePlaylist: (playlist: Playlist) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  toggleFavorite: (track: Track) => Promise<void>;
  isFavorite: (trackId: string) => boolean;
  selectTrackSource: (playlistId: string, trackId: string, sourceId: string) => Promise<void>;
  updateTrackMatches: (playlistId: string, updatedTrack: Track) => Promise<void>;
  updateSettings: (next: Partial<AppSettings>) => Promise<void>;
  clearAllData: () => Promise<void>;
  enqueueDownload: (params: {
    track: Track;
    source: AudioSourceOption;
    targetFormat?: AudioFormat;
    targetQuality?: QualityTier;
    playlistTitle?: string;
    autoSaveFile?: boolean;
  }) => Promise<DownloadJob | null>;
  enqueueBatchDownloads: (params: {
    items: Array<{ track: Track; source: AudioSourceOption }>;
    targetFormat?: AudioFormat;
    targetQuality?: QualityTier;
    playlistTitle?: string;
  }) => Promise<number>;
  pauseDownload: (jobId: string) => void;
  resumeDownload: (jobId: string) => void;
  cancelDownload: (jobId: string) => void;
  retryDownload: (jobId: string) => void;
  removeDownload: (jobId: string) => Promise<void>;
  saveCompletedFile: (jobId: string) => Promise<void>;
  exportCompletedAsZip: (jobIds: string[], archiveName: string, playlist?: Playlist) => Promise<void>;
  startPreview: (track: Track, source: AudioSourceOption) => void;
  togglePreviewPlayback: () => void;
  seekPreview: (seconds: number) => void;
  stopPreview: () => void;
  refreshProviders: () => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [downloads, setDownloads] = useState<DownloadJob[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [backendAvailable, setBackendAvailable] = useState<boolean>(false);
  const [ffmpegAvailable, setFfmpegAvailable] = useState<boolean>(false);
  const [isBootstrapped, setIsBootstrapped] = useState<boolean>(false);
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [preview, setPreview] = useState<PreviewState>({
    track: null,
    source: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    error: null,
    levels: [0.15, 0.25, 0.35, 0.28, 0.42, 0.22, 0.3, 0.18],
  });

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const downloadsRef = useRef(downloads);
  downloadsRef.current = downloads;

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const streamUrlsRef = useRef<Map<string, string>>(new Map());
  const pauseChunksRef = useRef<Map<string, Uint8Array[]>>(new Map());
  const activeRunnersRef = useRef<Set<string>>(new Set());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      const [provs, health] = await Promise.all([fetchProviders(), fetchHealth()]);
      setProviders(provs);
      setBackendAvailable(health.backendAvailable);
      setFfmpegAvailable(health.ffmpegAvailable);
    } catch {
      // keep existing state
    }
  }, []);

  // Bootstrap from IndexedDB & backend health/providers
  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        const [savedPlaylists, savedDownloads, savedFavorites, savedSettings] = await Promise.all([
          getAllPlaylists(),
          getAllDownloads(),
          getAllFavorites(),
          getSettingsFromDb(),
        ]);

        if (!mounted) return;

        // Recover any interrupted 'downloading' jobs on reload into 'failed' or 'paused'
        const normalizedDownloads = savedDownloads.map((job) =>
          job.status === 'downloading'
            ? {
                ...job,
                status: 'failed' as const,
                speedBytesPerSec: 0,
                errorMessage: 'Download interrupted when session closed. Click Retry to resume.',
              }
            : job
        );

        setPlaylists(savedPlaylists);
        setDownloads(normalizedDownloads);
        setFavorites(savedFavorites);
        setSettings(savedSettings);
      } finally {
        if (mounted) {
          setIsBootstrapped(true);
        }
      }
      await refreshProviders();
    }
    init();
    return () => {
      mounted = false;
    };
  }, [refreshProviders]);

  // Apply theme class cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [settings.theme]);

  // Web Audio API preview cleanup
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = '';
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const updateJobState = useCallback((jobId: string, patch: Partial<DownloadJob>) => {
    setDownloads((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const updated = { ...j, ...patch };
        saveDownloadJobToDb(updated).catch(() => {});
        return updated;
      })
    );
  }, []);

  const runDownloadJob = useCallback(
    async (job: DownloadJob, autoSaveFile = false) => {
      if (activeRunnersRef.current.has(job.id)) return;
      activeRunnersRef.current.add(job.id);

      const controller = new AbortController();
      abortControllersRef.current.set(job.id, controller);

      let streamUrl = streamUrlsRef.current.get(job.id);
      if (!streamUrl) {
        // Recreate job stream route on backend if session restarted
        try {
          const created = await createDownloadJobApi({
            trackId: job.trackId,
            playlistId: job.playlistId,
            playlistTitle: job.playlistTitle,
            trackNumber: job.trackNumber,
            title: job.title,
            artist: job.artist,
            album: job.album,
            artworkUrl: job.artworkUrl,
            source: {
              id: job.trackId,
              providerId: job.sourceProviderId,
              providerName: job.sourceProviderName,
              externalId: job.trackId,
              title: job.title,
              artist: job.artist,
              album: job.album,
              durationSec: null,
              sourceFormat: job.sourceFormat,
              codec: job.sourceFormat,
              isLossless: job.sourceIsLossless,
              bitrateKbps: job.sourceBitrateKbps,
              sampleRateHz: null,
              fileSizeBytes: job.bytesTotal,
              license: job.license,
              previewPermission: true,
              downloadPermission: true,
              downloadUrl: job.sourceUrl,
              confidenceScore: 100,
              confidenceLevel: 'exact',
              matchNotes: [],
            },
            targetFormat: job.targetFormat,
            targetQuality: job.targetQuality,
          });
          streamUrl = created.streamUrl;
          streamUrlsRef.current.set(job.id, streamUrl);
        } catch (err) {
          activeRunnersRef.current.delete(job.id);
          abortControllersRef.current.delete(job.id);
          updateJobState(job.id, {
            status: 'failed',
            speedBytesPerSec: 0,
            errorMessage: err instanceof Error ? err.message : 'Unable to initialize download stream.',
          });
          return;
        }
      }

      updateJobState(job.id, { status: 'downloading', errorMessage: undefined });

      const existingChunks = pauseChunksRef.current.get(job.id) ?? [];
      const resumeFrom = job.canResume ? job.bytesLoaded : 0;

      try {
        const { blob, bytesTotal } = await executeStreamingDownload({
          job,
          streamUrl,
          existingChunks,
          resumeFromBytes: resumeFrom,
          signal: controller.signal,
          onProgress: (upd) => {
            pauseChunksRef.current.set(job.id, upd.chunks);
            setDownloads((prev) =>
              prev.map((d) =>
                d.id === job.id
                  ? {
                      ...d,
                      bytesLoaded: upd.bytesLoaded,
                      bytesTotal: upd.bytesTotal,
                      progressPct: upd.progressPct,
                      speedBytesPerSec: upd.speedBytesPerSec,
                    }
                  : d
              )
            );
          },
        });

        await saveDownloadBlobToDb(job.id, blob, job.filename);
        pauseChunksRef.current.delete(job.id);

        updateJobState(job.id, {
          status: 'completed',
          progressPct: 100,
          bytesLoaded: bytesTotal,
          bytesTotal,
          speedBytesPerSec: 0,
          blobStored: true,
          completedAt: new Date().toISOString(),
        });

        if (autoSaveFile) {
          triggerBrowserFileSave(blob, job.filename);
        }
        pushToast('success', `Completed: ${job.filename}`);
      } catch (err) {
        if (controller.signal.aborted) {
          const current = downloadsRef.current.find((d) => d.id === job.id);
          if (current?.status !== 'paused' && current?.status !== 'cancelled') {
            updateJobState(job.id, { status: 'cancelled', speedBytesPerSec: 0 });
          }
        } else {
          pauseChunksRef.current.delete(job.id);
          const message = err instanceof Error ? err.message : 'Network download failure';
          updateJobState(job.id, {
            status: 'failed',
            speedBytesPerSec: 0,
            errorMessage: message,
          });
          pushToast('error', `Download failed: ${job.title}`);
        }
      } finally {
        activeRunnersRef.current.delete(job.id);
        abortControllersRef.current.delete(job.id);
      }
    },
    [pushToast, updateJobState]
  );

  // Queue scheduler: promote pending downloads up to maxConcurrentDownloads
  useEffect(() => {
    if (!isBootstrapped) return;
    const activeCount = downloads.filter((d) => d.status === 'downloading').length;
    const slots = Math.max(0, settings.maxConcurrentDownloads - activeCount);
    if (slots === 0) return;

    const pending = downloads
      .filter((d) => d.status === 'pending' && !activeRunnersRef.current.has(d.id))
      .slice(0, slots);

    for (const job of pending) {
      runDownloadJob(job, false);
    }
  }, [downloads, isBootstrapped, runDownloadJob, settings.maxConcurrentDownloads]);

  const enqueueDownload = useCallback(
    async (params: {
      track: Track;
      source: AudioSourceOption;
      targetFormat?: AudioFormat;
      targetQuality?: QualityTier;
      playlistTitle?: string;
      autoSaveFile?: boolean;
    }): Promise<DownloadJob | null> => {
      if (!params.source.downloadPermission) {
        pushToast('warning', 'This source permits streaming preview only and cannot be downloaded.');
        return null;
      }
      try {
        const format = params.targetFormat ?? settingsRef.current.defaultFormat;
        const quality = params.targetQuality ?? settingsRef.current.defaultQuality;

        const { download, streamUrl } = await createDownloadJobApi({
          trackId: params.track.id,
          playlistId: params.track.playlistId,
          playlistTitle: params.playlistTitle,
          trackNumber: params.track.trackNumber,
          title: params.track.title,
          artist: params.track.artist,
          album: params.track.album,
          artworkUrl: params.track.artworkUrl || params.source.artworkUrl,
          source: params.source,
          targetFormat: format,
          targetQuality: quality,
        });

        streamUrlsRef.current.set(download.id, streamUrl);
        await saveDownloadJobToDb(download);
        setDownloads((prev) => [download, ...prev]);
        pushToast('info', `Queued ${download.filename}`);

        if (params.autoSaveFile) {
          runDownloadJob(download, true);
        }
        return download;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Could not queue download.');
        return null;
      }
    },
    [pushToast, runDownloadJob]
  );

  const enqueueBatchDownloads = useCallback(
    async (params: {
      items: Array<{ track: Track; source: AudioSourceOption }>;
      targetFormat?: AudioFormat;
      targetQuality?: QualityTier;
      playlistTitle?: string;
    }): Promise<number> => {
      let queued = 0;
      for (const item of params.items) {
        if (!item.source.downloadPermission) continue;
        const created = await enqueueDownload({
          track: item.track,
          source: item.source,
          targetFormat: params.targetFormat,
          targetQuality: params.targetQuality,
          playlistTitle: params.playlistTitle,
          autoSaveFile: false,
        });
        if (created) queued++;
      }
      return queued;
    },
    [enqueueDownload]
  );

  const pauseDownload = useCallback(
    (jobId: string) => {
      const job = downloadsRef.current.find((d) => d.id === jobId);
      if (!job || !job.canResume) {
        pushToast('warning', 'Live FFmpeg transcode streams cannot be paused mid-stream; cancel instead.');
        return;
      }
      updateJobState(jobId, { status: 'paused', speedBytesPerSec: 0 });
      abortControllersRef.current.get(jobId)?.abort();
    },
    [pushToast, updateJobState]
  );

  const resumeDownload = useCallback(
    (jobId: string) => {
      const job = downloadsRef.current.find((d) => d.id === jobId);
      if (!job || job.status !== 'paused') return;
      updateJobState(jobId, { status: 'pending', errorMessage: undefined });
    },
    [updateJobState]
  );

  const cancelDownload = useCallback(
    (jobId: string) => {
      pauseChunksRef.current.delete(jobId);
      updateJobState(jobId, { status: 'cancelled', speedBytesPerSec: 0 });
      abortControllersRef.current.get(jobId)?.abort();
    },
    [updateJobState]
  );

  const retryDownload = useCallback(
    (jobId: string) => {
      pauseChunksRef.current.delete(jobId);
      updateJobState(jobId, {
        status: 'pending',
        progressPct: 0,
        bytesLoaded: 0,
        speedBytesPerSec: 0,
        errorMessage: undefined,
      });
    },
    [updateJobState]
  );

  const removeDownload = useCallback(async (jobId: string) => {
    abortControllersRef.current.get(jobId)?.abort();
    pauseChunksRef.current.delete(jobId);
    streamUrlsRef.current.delete(jobId);
    await deleteDownloadJobFromDb(jobId);
    setDownloads((prev) => prev.filter((d) => d.id !== jobId));
  }, []);

  const saveCompletedFile = useCallback(
    async (jobId: string) => {
      const record = await getDownloadBlobFromDb(jobId);
      const job = downloadsRef.current.find((d) => d.id === jobId);
      if (!record || !job) {
        pushToast('error', 'Audio file buffer was not found in browser storage. Please retry the download.');
        return;
      }
      triggerBrowserFileSave(record.blob, job.filename);
    },
    [pushToast]
  );

  const exportCompletedAsZip = useCallback(
    async (jobIds: string[], archiveName: string, playlist?: Playlist) => {
      const items: Array<{ job: DownloadJob; blob: Blob }> = [];
      for (const id of jobIds) {
        const job = downloadsRef.current.find((d) => d.id === id && d.status === 'completed');
        if (!job) continue;
        const stored = await getDownloadBlobFromDb(id);
        if (stored) {
          items.push({ job, blob: stored.blob });
        }
      }
      if (items.length === 0) {
        pushToast('warning', 'No completed downloaded audio files available to archive.');
        return;
      }
      const { blob, filename } = await buildZipArchiveFromDownloads({
        archiveName,
        items,
        playlist,
        includeMetadata: settingsRef.current.includeMetadataInZip,
      });
      triggerBrowserFileSave(blob, filename);
      pushToast('success', `Exported ZIP archive (${items.length} tracks): ${filename}`);
    },
    [pushToast]
  );

  const savePlaylist = useCallback(
    async (playlist: Playlist) => {
      await savePlaylistToDb(playlist);
      setPlaylists((prev) => {
        const filtered = prev.filter((p) => p.id !== playlist.id);
        return [playlist, ...filtered];
      });
    },
    []
  );

  const updatePlaylist = useCallback(async (playlist: Playlist) => {
    const next = { ...playlist, updatedAt: new Date().toISOString() };
    await savePlaylistToDb(next);
    setPlaylists((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);

  const deletePlaylist = useCallback(async (playlistId: string) => {
    await deletePlaylistFromDb(playlistId);
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
  }, []);

  const toggleFavorite = useCallback(
    async (track: Track) => {
      const exists = favorites.some((f) => f.id === track.id);
      if (exists) {
        await removeFavoriteTrackFromDb(track.id);
        setFavorites((prev) => prev.filter((f) => f.id !== track.id));
      } else {
        await saveFavoriteTrackToDb(track);
        setFavorites((prev) => [{ ...track, isFavorite: true }, ...prev]);
      }
    },
    [favorites]
  );

  const isFavorite = useCallback(
    (trackId: string) => favorites.some((f) => f.id === trackId),
    [favorites]
  );

  const selectTrackSource = useCallback(
    async (playlistId: string, trackId: string, sourceId: string) => {
      const targetPl = playlists.find((p) => p.id === playlistId);
      if (!targetPl) return;
      const updatedTracks = targetPl.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const chosen = t.matchedSources.find((s) => s.id === sourceId);
        return {
          ...t,
          selectedSourceId: sourceId,
          matchStatus: chosen ? chosen.confidenceLevel : t.matchStatus,
          matchConfidenceScore: chosen ? chosen.confidenceScore : t.matchConfidenceScore,
        };
      });
      const updatedPl = { ...targetPl, tracks: updatedTracks, updatedAt: new Date().toISOString() };
      await savePlaylistToDb(updatedPl);
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updatedPl : p)));
      if (selectedTrack?.id === trackId) {
        const refreshed = updatedTracks.find((t) => t.id === trackId) ?? null;
        setSelectedTrack(refreshed);
      }
    },
    [playlists, selectedTrack]
  );

  const updateTrackMatches = useCallback(
    async (playlistId: string, updatedTrack: Track) => {
      const targetPl = playlists.find((p) => p.id === playlistId);
      if (!targetPl) return;
      const updatedTracks = targetPl.tracks.map((t) =>
        t.id === updatedTrack.id ? updatedTrack : t
      );
      const updatedPl = { ...targetPl, tracks: updatedTracks, updatedAt: new Date().toISOString() };
      await savePlaylistToDb(updatedPl);
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updatedPl : p)));
      if (selectedTrack?.id === updatedTrack.id) {
        setSelectedTrack(updatedTrack);
      }
    },
    [playlists, selectedTrack]
  );

  const updateSettings = useCallback(async (next: Partial<AppSettings>) => {
    const merged = { ...settingsRef.current, ...next };
    await saveSettingsToDb(merged);
    setSettings(merged);
  }, []);

  const clearAllData = useCallback(async () => {
    abortControllersRef.current.forEach((ctrl) => ctrl.abort());
    abortControllersRef.current.clear();
    pauseChunksRef.current.clear();
    await clearAllIndexedDbData();
    setPlaylists([]);
    setDownloads([]);
    setFavorites([]);
    setSettings(DEFAULT_SETTINGS);
    setSelectedTrack(null);
    pushToast('info', 'All local playlists, favorites, and download history cleared.');
  }, [pushToast]);

  // Web Audio API Preview Player
  const startMeterLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const tick = () => {
      const analyser = analyserRef.current;
      const audio = audioElRef.current;
      if (analyser && audio && !audio.paused) {
        const buf = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(buf);
        const bars = 8;
        const step = Math.max(1, Math.floor(buf.length / bars));
        const levels: number[] = [];
        for (let i = 0; i < bars; i++) {
          const val = buf[i * step] ?? 0;
          levels.push(Math.max(0.12, val / 255));
        }
        setPreview((prev) => ({
          ...prev,
          currentTime: audio.currentTime || 0,
          duration: Number.isFinite(audio.duration) ? audio.duration : prev.duration,
          levels,
        }));
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const startPreview = useCallback(
    (track: Track, source: AudioSourceOption) => {
      if (!source.previewPermission || !source.previewUrl) {
        setPreview({
          track,
          source,
          isPlaying: false,
          currentTime: 0,
          duration: track.durationSec || 0,
          error: 'Audio preview is not permitted or unavailable for this source.',
          levels: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
        });
        return;
      }

      if (audioElRef.current) {
        audioElRef.current.pause();
      }

      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.src = source.previewUrl;
      audioElRef.current = audio;

      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        const mediaNode = audioCtxRef.current.createMediaElementSource(audio);
        const analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 64;
        mediaNode.connect(analyser);
        analyser.connect(audioCtxRef.current.destination);
        analyserRef.current = analyser;
      } catch {
        // Fallback if Web Audio CORS restricts remote host; HTMLAudioElement still plays cleanly
        analyserRef.current = null;
      }

      audio.ontimeupdate = () => {
        setPreview((prev) => ({
          ...prev,
          currentTime: audio.currentTime || 0,
          duration: Number.isFinite(audio.duration) ? audio.duration : prev.duration,
        }));
      };

      audio.onended = () => {
        setPreview((prev) => ({ ...prev, isPlaying: false, currentTime: 0 }));
      };

      audio.onerror = () => {
        setPreview((prev) => ({
          ...prev,
          isPlaying: false,
          error: 'Browser could not decode this preview format directly. Try downloading the track.',
        }));
      };

      setPreview({
        track,
        source,
        isPlaying: true,
        currentTime: 0,
        duration: source.durationSec || track.durationSec || 0,
        error: null,
        levels: [0.3, 0.5, 0.7, 0.4, 0.6, 0.8, 0.5, 0.3],
      });

      audio
        .play()
        .then(() => {
          startMeterLoop();
        })
        .catch(() => {
          setPreview((prev) => ({
            ...prev,
            isPlaying: false,
            error: 'Audio playback requires direct user interaction or format is unsupported in browser preview.',
          }));
        });
    },
    [startMeterLoop]
  );

  const togglePreviewPlayback = useCallback(() => {
    const audio = audioElRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          setPreview((prev) => ({ ...prev, isPlaying: true, error: null }));
          startMeterLoop();
        })
        .catch(() => {});
    } else {
      audio.pause();
      setPreview((prev) => ({ ...prev, isPlaying: false }));
    }
  }, [startMeterLoop]);

  const seekPreview = useCallback((seconds: number) => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setPreview((prev) => ({ ...prev, currentTime: seconds }));
  }, []);

  const stopPreview = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
    }
    setPreview({
      track: null,
      source: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      error: null,
      levels: [0.15, 0.25, 0.35, 0.28, 0.42, 0.22, 0.3, 0.18],
    });
  }, []);

  const value = useMemo<VaultContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      playlists,
      favorites,
      downloads,
      settings,
      providers,
      backendAvailable,
      ffmpegAvailable,
      isBootstrapped,
      selectedTrack,
      setSelectedTrack,
      preview,
      toasts,
      dismissToast,
      pushToast,
      savePlaylist,
      updatePlaylist,
      deletePlaylist,
      toggleFavorite,
      isFavorite,
      selectTrackSource,
      updateTrackMatches,
      updateSettings,
      clearAllData,
      enqueueDownload,
      enqueueBatchDownloads,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      retryDownload,
      removeDownload,
      saveCompletedFile,
      exportCompletedAsZip,
      startPreview,
      togglePreviewPlayback,
      seekPreview,
      stopPreview,
      refreshProviders,
    }),
    [
      activeTab,
      playlists,
      favorites,
      downloads,
      settings,
      providers,
      backendAvailable,
      ffmpegAvailable,
      isBootstrapped,
      selectedTrack,
      preview,
      toasts,
      dismissToast,
      pushToast,
      savePlaylist,
      updatePlaylist,
      deletePlaylist,
      toggleFavorite,
      isFavorite,
      selectTrackSource,
      updateTrackMatches,
      updateSettings,
      clearAllData,
      enqueueDownload,
      enqueueBatchDownloads,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      retryDownload,
      removeDownload,
      saveCompletedFile,
      exportCompletedAsZip,
      startPreview,
      togglePreviewPlayback,
      seekPreview,
      stopPreview,
      refreshProviders,
    ]
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault must be used within VaultProvider');
  return ctx;
}
