import type { AudioFormat, QualityOptionDescriptor, QualityTier } from '../types/music';

export function isLosslessFormat(format: AudioFormat | string): boolean {
  const f = format.toLowerCase();
  return f === 'flac' || f === 'wav' || f === 'alac' || f === 'aiff';
}

export function getAllowedOutputFormats(
  sourceFormat: Exclude<AudioFormat, 'original'>,
  sourceIsLossless: boolean,
  sourceBitrateKbps: number | null,
  selectedTier: QualityTier
): QualityOptionDescriptor[] {
  const formats: AudioFormat[] = ['original', 'flac', 'wav', 'mp3', 'ogg'];

  return formats.map((fmt) => {
    if (fmt === 'original') {
      return {
        format: 'original',
        label: `Original (${sourceFormat.toUpperCase()})`,
        allowed: true,
        isOriginal: true,
        isTranscoded: false,
        isLosslessOutput: sourceIsLossless,
        explanation: sourceIsLossless
          ? `Bit-exact original ${sourceFormat.toUpperCase()} lossless stream with zero re-encoding.`
          : `Original ${sourceFormat.toUpperCase()} source stream${sourceBitrateKbps ? ` (~${sourceBitrateKbps} kbps)` : ''} without re-encoding.`,
      };
    }

    if (fmt === 'flac' || fmt === 'wav') {
      if (!sourceIsLossless) {
        return {
          format: fmt,
          label: fmt.toUpperCase(),
          allowed: false,
          isOriginal: false,
          isTranscoded: false,
          isLosslessOutput: false,
          explanation: `Blocked: source is lossy (${sourceFormat.toUpperCase()}).`,
          blockedReason: `Cannot convert lossy ${sourceFormat.toUpperCase()} into ${fmt.toUpperCase()} — transcoding lossy audio to a lossless container does not restore discarded frequency data.`,
        };
      }

      const isOriginal = fmt === sourceFormat;
      return {
        format: fmt,
        label: fmt.toUpperCase(),
        allowed: true,
        isOriginal,
        isTranscoded: !isOriginal,
        isLosslessOutput: true,
        explanation: isOriginal
          ? `Native ${fmt.toUpperCase()} lossless source.`
          : `Lossless ${sourceFormat.toUpperCase()} to ${fmt.toUpperCase()} conversion via FFmpeg (no fidelity loss).`,
      };
    }

    // Lossy outputs: mp3 or ogg
    const tierBitrate =
      selectedTier === 'original_lossless' || selectedTier === 'high'
        ? 320
        : selectedTier === 'medium'
          ? 192
          : 128;

    const isSameFormat = fmt === sourceFormat;
    const effectiveBitrate =
      !sourceIsLossless && sourceBitrateKbps && sourceBitrateKbps < tierBitrate
        ? sourceBitrateKbps
        : tierBitrate;

    if (isSameFormat && (selectedTier === 'original_lossless' || selectedTier === 'high')) {
      return {
        format: fmt,
        label: fmt.toUpperCase(),
        allowed: true,
        isOriginal: true,
        isTranscoded: false,
        isLosslessOutput: false,
        explanation: `Passes through original ${fmt.toUpperCase()} source without unnecessary generation loss.`,
      };
    }

    return {
      format: fmt,
      label: fmt.toUpperCase(),
      allowed: true,
      isOriginal: false,
      isTranscoded: true,
      isLosslessOutput: false,
      explanation: sourceIsLossless
        ? `Transcodes lossless ${sourceFormat.toUpperCase()} source to ${fmt.toUpperCase()} (${effectiveBitrate} kbps) via FFmpeg.`
        : `Re-encodes ${sourceFormat.toUpperCase()} to ${fmt.toUpperCase()} at ~${effectiveBitrate} kbps for ${selectedTier} size/compatibility.`,
    };
  });
}

export function resolveEffectiveFormat(
  preferredFormat: AudioFormat,
  sourceFormat: Exclude<AudioFormat, 'original'>,
  sourceIsLossless: boolean,
  sourceBitrateKbps: number | null,
  selectedTier: QualityTier
): QualityOptionDescriptor {
  const options = getAllowedOutputFormats(
    sourceFormat,
    sourceIsLossless,
    sourceBitrateKbps,
    selectedTier
  );
  const match = options.find((opt) => opt.format === preferredFormat);
  if (match && match.allowed) return match;
  return options[0]; // Original fallback
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '--:--';
  }
  const rounded = Math.round(seconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '--';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}
