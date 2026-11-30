import type { AudioSourceOption, MatchConfidenceLevel } from '../types/music';

const VERSION_KEYWORDS = [
  'live',
  'remix',
  'acoustic',
  'instrumental',
  'karaoke',
  'cover',
  'sped up',
  'slowed',
  'reverb',
  'radio edit',
  'demo',
  'unplugged',
] as const;

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(feat\.?[^)]*\)/gi, '')
    .replace(/\[feat\.?[^\]]*\]/gi, '')
    .replace(/\bfeat\.?\s+.+$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectVersionTags(title: string): string[] {
  const lower = title.toLowerCase();
  const found: string[] = [];
  for (const kw of VERSION_KEYWORDS) {
    const pattern = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (pattern.test(lower)) {
      found.push(kw);
    }
  }
  return found;
}

export function tokenSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const setA = new Set(na.split(' ').filter(Boolean));
  const setB = new Set(nb.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  const jaccard = intersection / union;

  // Containment bonus when one normalized title cleanly contains the other
  const containsBonus = na.includes(nb) || nb.includes(na) ? 0.15 : 0;
  return Math.min(1, jaccard + containsBonus);
}

export function classifyConfidence(score: number): MatchConfidenceLevel {
  if (score >= 90) return 'exact';
  if (score >= 75) return 'high';
  if (score >= 52) return 'possible';
  return 'none';
}

export interface MatchCandidateInput {
  title: string;
  artist: string;
  album?: string;
  durationSec?: number | null;
}

export interface MatchEvaluation {
  score: number;
  level: MatchConfidenceLevel;
  notes: string[];
}

export function evaluateTrackMatch(
  target: MatchCandidateInput,
  candidate: MatchCandidateInput
): MatchEvaluation {
  const notes: string[] = [];

  const titleSim = tokenSimilarity(target.title, candidate.title);
  const artistSim = tokenSimilarity(target.artist, candidate.artist);
  const albumSim =
    target.album && candidate.album ? tokenSimilarity(target.album, candidate.album) : null;

  // Base weighted score: title 48, artist 34, album 8, duration 10
  let score = titleSim * 48 + artistSim * 34;

  if (titleSim >= 0.98) {
    notes.push('Exact title match');
  } else if (titleSim >= 0.7) {
    notes.push('Strong title similarity');
  } else {
    notes.push('Partial title overlap');
  }

  if (artistSim >= 0.98) {
    notes.push('Exact artist match');
  } else if (artistSim >= 0.65) {
    notes.push('Artist name aligned');
  } else if (
    normalizeText(target.artist) === 'unknown artist' ||
    normalizeText(target.artist) === ''
  ) {
    // Do not overly penalize if manual import omitted artist
    score += 12;
    notes.push('Target artist unspecified');
  } else {
    notes.push('Artist mismatch risk');
  }

  if (albumSim !== null) {
    score += albumSim * 8;
    if (albumSim >= 0.8) {
      notes.push('Album metadata matches');
    }
  } else {
    score += 4;
  }

  // Duration comparison (10 points max, penalty for severe discrepancy)
  if (
    target.durationSec &&
    candidate.durationSec &&
    target.durationSec > 0 &&
    candidate.durationSec > 0
  ) {
    const diff = Math.abs(target.durationSec - candidate.durationSec);
    if (diff <= 3) {
      score += 10;
      notes.push(`Duration within ${diff}s`);
    } else if (diff <= 10) {
      score += 6;
      notes.push(`Duration delta ${diff}s`);
    } else if (diff <= 25) {
      score += 2;
      notes.push(`Noticeable duration difference (${diff}s)`);
    } else {
      score -= 12;
      notes.push(`Large duration discrepancy (${diff}s)`);
    }
  } else {
    score += 5;
  }

  // Version protection: never match live/remix/cover when original studio is requested
  const targetVersions = detectVersionTags(target.title);
  const candidateVersions = detectVersionTags(candidate.title);

  const unexpectedVersions = candidateVersions.filter((tag) => !targetVersions.includes(tag));
  const missingExpectedVersions = targetVersions.filter(
    (tag) => !candidateVersions.includes(tag)
  );

  if (unexpectedVersions.length > 0) {
    score -= 28;
    notes.push(`Version mismatch: candidate is ${unexpectedVersions.join(', ')}`);
  }

  if (missingExpectedVersions.length > 0) {
    score -= 18;
    notes.push(`Missing requested version tag: ${missingExpectedVersions.join(', ')}`);
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const level = classifyConfidence(clamped);

  return {
    score: clamped,
    level,
    notes,
  };
}

export function rankAudioSources(
  target: MatchCandidateInput,
  candidates: AudioSourceOption[]
): AudioSourceOption[] {
  return candidates
    .map((cand) => {
      const evaluation = evaluateTrackMatch(target, {
        title: cand.title,
        artist: cand.artist,
        album: cand.album,
        durationSec: cand.durationSec,
      });
      return {
        ...cand,
        confidenceScore: evaluation.score,
        confidenceLevel: evaluation.level,
        matchNotes: evaluation.notes,
      };
    })
    .filter((cand) => cand.confidenceScore >= 40)
    .sort((a, b) => {
      if (b.confidenceScore !== a.confidenceScore) {
        return b.confidenceScore - a.confidenceScore;
      }
      if (a.isLossless !== b.isLossless) {
        return a.isLossless ? -1 : 1;
      }
      return (b.bitrateKbps ?? 0) - (a.bitrateKbps ?? 0);
    });
}
