export type PlatformId =
  | 'spotify'
  | 'apple_music'
  | 'youtube_music'
  | 'internet_archive'
  | 'wikimedia_commons'
  | 'public_domain_vault'
  | 'manual';

export type AudioSourceId =
  | 'internet_archive'
  | 'wikimedia_commons'
  | 'public_domain_vault';

export type AudioFormat = 'flac' | 'wav' | 'mp3' | 'ogg' | 'm4a' | 'original';

export type QualityTier = 'original_lossless' | 'high' | 'medium' | 'low';

export type MatchConfidenceLevel = 'exact' | 'high' | 'possible' | 'none';

export type WorkspaceTab =
  | 'dashboard'
  | 'import'
  | 'playlists'
  | 'explorer'
  | 'downloads'
  | 'queue'
  | 'favorites'
  | 'settings';

export interface ProviderInfo {
  id: PlatformId;
  name: string;
  category: 'open_catalog' | 'public_metadata_only' | 'manual';
  availability: 'available' | 'metadata_only_restricted' | 'local_input';
  canImportPlaylist: boolean;
  canDownloadAudio: boolean;
  corsSupported: boolean;
  description: string;
  legalNote: string;
  urlExamples: string[];
}

export interface AudioSourceOption {
  id: string;
  providerId: AudioSourceId;
  providerName: string;
  externalId: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number | null;
  releaseYear?: number | null;
  artworkUrl?: string;
  sourceFormat: Exclude<AudioFormat, 'original'>;
  codec: string;
  isLossless: boolean;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  fileSizeBytes: number | null;
  license: string;
  attribution?: string;
  previewPermission: boolean;
  downloadPermission: boolean;
  previewUrl?: string;
  downloadUrl: string;
  sourcePageUrl?: string;
  confidenceScore: number;
  confidenceLevel: MatchConfidenceLevel;
  matchNotes: string[];
}

export interface Track {
  id: string;
  playlistId?: string;
  trackNumber: number;
  title: string;
  artist: string;
  album: string;
  durationSec: number | null;
  releaseYear?: number | null;
  artworkUrl?: string;
  sourcePlatform: PlatformId;
  externalUrl?: string;
  isrc?: string;
  explicit?: boolean;
  matchStatus: MatchConfidenceLevel;
  matchConfidenceScore: number;
  matchedSources: AudioSourceOption[];
  selectedSourceId?: string;
  isFavorite?: boolean;
  addedAt: string;
}

export interface Playlist {
  id: string;
  title: string;
  description?: string;
  owner: string;
  sourcePlatform: PlatformId;
  sourceUrl?: string;
  externalId?: string;
  artworkUrl?: string;
  trackCount: number;
  tracks: Track[];
  importedAt: string;
  updatedAt: string;
  importStatus: 'ready' | 'partial' | 'metadata_only';
  importNote?: string;
}

export type DownloadStatus =
  | 'pending'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadJob {
  id: string;
  trackId: string;
  playlistId?: string;
  playlistTitle?: string;
  trackNumber: number;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  sourceProviderId: AudioSourceId;
  sourceProviderName: string;
  sourceUrl: string;
  sourceFormat: Exclude<AudioFormat, 'original'>;
  sourceIsLossless: boolean;
  sourceBitrateKbps: number | null;
  targetFormat: AudioFormat;
  targetQuality: QualityTier;
  isTranscoded: boolean;
  conversionSummary: string;
  filename: string;
  license: string;
  status: DownloadStatus;
  progressPct: number;
  bytesLoaded: number;
  bytesTotal: number | null;
  speedBytesPerSec: number;
  canResume: boolean;
  errorMessage?: string;
  createdAt: string;
  completedAt?: string;
  blobStored?: boolean;
}

export interface AppSettings {
  defaultFormat: AudioFormat;
  defaultQuality: QualityTier;
  maxConcurrentDownloads: number;
  autoDeduplicate: boolean;
  theme: 'dark' | 'light';
  accentColor: 'violet' | 'blue';
  includeMetadataInZip: boolean;
}

export interface PlaylistValidationResult {
  valid: boolean;
  provider: PlatformId | null;
  playlistId: string | null;
  normalizedUrl?: string;
  tracksAccessiblePublicly: boolean;
  errorCode?: string;
  message: string;
}

export interface QualityOptionDescriptor {
  format: AudioFormat;
  label: string;
  allowed: boolean;
  isOriginal: boolean;
  isTranscoded: boolean;
  isLosslessOutput: boolean;
  explanation: string;
  blockedReason?: string;
}

export interface PublicUrlImportNotice {
  restricted: true;
  provider: PlatformId;
  playlistTitle: string;
  owner: string;
  artworkUrl?: string;
  normalizedUrl: string;
  message: string;
}
