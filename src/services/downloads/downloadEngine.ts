import JSZip from 'jszip';
import type { DownloadJob, Playlist } from '../../types/music';
import { resolveUniqueFilename, sanitizeFilename } from '../../utils/urlParser';

export interface ActiveDownloadController {
  abort: () => void;
  chunks: Uint8Array[];
  bytesLoaded: number;
}

export function triggerBrowserFileSave(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function executeStreamingDownload(params: {
  job: DownloadJob;
  streamUrl: string;
  existingChunks?: Uint8Array[];
  resumeFromBytes?: number;
  signal: AbortSignal;
  onProgress: (update: {
    bytesLoaded: number;
    bytesTotal: number | null;
    progressPct: number;
    speedBytesPerSec: number;
    chunks: Uint8Array[];
  }) => void;
}): Promise<{ blob: Blob; bytesTotal: number }> {
  const { job, streamUrl, existingChunks = [], resumeFromBytes = 0, signal, onProgress } = params;

  const headers: Record<string, string> = {};
  if (resumeFromBytes > 0 && job.canResume) {
    headers.Range = `bytes=${resumeFromBytes}-`;
  }

  let response: Response;
  try {
    response = await fetch(streamUrl, { headers, signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error(
      'Unable to fetch audio stream (network failure or remote server CORS policy blocked browser access).'
    );
  }

  if (!response.ok && response.status !== 206) {
    const errText = await response.text().catch(() => '');
    let parsedMsg = `Download failed with HTTP ${response.status}`;
    try {
      const json = JSON.parse(errText);
      if (json?.message) parsedMsg = json.message;
    } catch {
      // ignore
    }
    throw new Error(parsedMsg);
  }

  const isPartial = response.status === 206;
  const chunks: Uint8Array[] = isPartial ? [...existingChunks] : [];
  let bytesLoaded = isPartial ? resumeFromBytes : 0;

  let bytesTotal: number | null = job.bytesTotal;
  const contentRange = response.headers.get('content-range');
  if (contentRange) {
    const totalMatch = contentRange.match(/\/(\d+)$/);
    if (totalMatch) {
      bytesTotal = Number(totalMatch[1]);
    }
  } else {
    const contentLength = response.headers.get('content-length');
    if (contentLength) {
      bytesTotal = Number(contentLength);
    }
  }

  if (!response.body) {
    const fallbackBlob = await response.blob();
    const total = fallbackBlob.size;
    return { blob: fallbackBlob, bytesTotal: total };
  }

  const reader = response.body.getReader();
  const startedAt = performance.now();
  let lastReportAt = startedAt;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      bytesLoaded += value.byteLength;
      const now = performance.now();
      if (now - lastReportAt >= 120) {
        const elapsedSec = Math.max(0.05, (now - startedAt) / 1000);
        const sessionLoaded = isPartial ? bytesLoaded - resumeFromBytes : bytesLoaded;
        const speedBytesPerSec = sessionLoaded / elapsedSec;
        const progressPct =
          bytesTotal && bytesTotal > 0
            ? Math.min(99, Math.round((bytesLoaded / bytesTotal) * 100))
            : 0;
        onProgress({
          bytesLoaded,
          bytesTotal,
          progressPct,
          speedBytesPerSec,
          chunks,
        });
        lastReportAt = now;
      }
    }
  }

  const finalTotal = bytesTotal ?? bytesLoaded;
  const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
  const sessionLoaded = isPartial ? bytesLoaded - resumeFromBytes : bytesLoaded;

  onProgress({
    bytesLoaded,
    bytesTotal: finalTotal,
    progressPct: 100,
    speedBytesPerSec: sessionLoaded / elapsedSec,
    chunks,
  });

  const mimeType = response.headers.get('content-type') || 'audio/mpeg';
  const blobParts: BlobPart[] = chunks.map(
    (c) => c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength) as ArrayBuffer
  );
  const blob = new Blob(blobParts, { type: mimeType });
  return { blob, bytesTotal: blob.size };
}

export async function buildZipArchiveFromDownloads(params: {
  archiveName: string;
  items: Array<{ job: DownloadJob; blob: Blob }>;
  playlist?: Playlist;
  includeMetadata: boolean;
}): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const usedNames = new Set<string>();
  const m3uLines = ['#EXTM3U'];

  const sorted = [...params.items].sort((a, b) => a.job.trackNumber - b.job.trackNumber);

  for (const { job, blob } of sorted) {
    const ext = job.filename.split('.').pop() || job.sourceFormat;
    const base = job.filename.replace(/\.[^.]+$/, '');
    const uniqueName = resolveUniqueFilename(base, ext, usedNames);
    zip.file(uniqueName, blob);
    m3uLines.push(`#EXTINF:-1,${job.artist} - ${job.title}`);
    m3uLines.push(uniqueName);
  }

  if (params.includeMetadata) {
    const manifest = {
      exportedAt: new Date().toISOString(),
      application: 'MusicVault',
      playlist: params.playlist
        ? {
            title: params.playlist.title,
            owner: params.playlist.owner,
            sourcePlatform: params.playlist.sourcePlatform,
            sourceUrl: params.playlist.sourceUrl,
            trackCount: params.playlist.trackCount,
          }
        : undefined,
      tracks: sorted.map(({ job }) => ({
        trackNumber: job.trackNumber,
        title: job.title,
        artist: job.artist,
        album: job.album,
        filename: job.filename,
        sourceProvider: job.sourceProviderName,
        sourceFormat: job.sourceFormat,
        targetFormat: job.targetFormat,
        isTranscoded: job.isTranscoded,
        license: job.license,
      })),
    };
    zip.file('playlist-metadata.json', JSON.stringify(manifest, null, 2));
    zip.file('playlist.m3u', m3uLines.join('\n'));
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE', // Audio files are already compressed; STORE keeps export fast and faithful
  });
  const safeArchive = `${sanitizeFilename(params.archiveName || 'musicvault-export')}.zip`;
  return { blob: zipBlob, filename: safeArchive };
}
