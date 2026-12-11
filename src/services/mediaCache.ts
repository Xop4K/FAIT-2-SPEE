import { EXERCICES_BY_ID } from '../data/catalog';
import type { Programme } from '../types/workout';

const MEDIA_CACHE_NAME = 'fait2spee-media-v1';

export interface MediaCacheTarget {
  primary: string;
  fallback?: string;
  fallbacks?: string[];
}

export function isAllowedImageContentType(contentType: string | null | undefined): boolean {
  const normalized = (contentType ?? '').trim().toLowerCase();
  if (!normalized) return true;
  if (normalized.includes('text/html') || normalized.includes('application/xhtml')) {
    return false;
  }
  return normalized.startsWith('image/');
}

async function isValidImageResponse(response: Response): Promise<boolean> {
  if (!response.ok) return false;
  const contentType = response.headers.get('content-type');
  if (!isAllowedImageContentType(contentType)) {
    return false;
  }
  const blob = await response.clone().blob();
  if (blob.size === 0) return false;

  // Reject HTML SPA fallback documents even if served with missing/odd headers
  const head = await blob.slice(0, 64).text();
  const trimmedHead = head.trimStart().toLowerCase();
  if (
    trimmedHead.startsWith('<!doctype html') ||
    trimmedHead.startsWith('<html') ||
    trimmedHead.startsWith('<?xml')
  ) {
    return false;
  }
  return true;
}

export function collectActiveProgrammeMediaTargets(
  programmes: Programme[],
): MediaCacheTarget[] {
  const seenIds = new Set<number>();
  const targets: MediaCacheTarget[] = [];

  const source = programmes.some((p) => p.actif)
    ? programmes.filter((p) => p.actif)
    : programmes;

  for (const prog of source) {
    for (const ex of prog.exercices) {
      if (seenIds.has(ex.exerciceId)) continue;
      seenIds.add(ex.exerciceId);
      const item = EXERCICES_BY_ID.get(ex.exerciceId);
      if (!item?.illustration) continue;
      targets.push({
        primary: item.illustration,
        fallback: item.fallbackIllustration ?? item.previewImage,
        fallbacks: item.illustrationFallbacks,
      });
    }
  }

  return targets;
}

export function isMediaCacheSupported(): boolean {
  return typeof window !== 'undefined' && 'caches' in window;
}

export function isSafeImageUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('assets/')
  );
}

export async function matchCachedMediaUrl(url: string): Promise<string | null> {
  if (!isMediaCacheSupported() || !isSafeImageUrl(url)) return null;
  try {
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    const response = await cache.match(url);
    if (!response) return null;

    if (!(await isValidImageResponse(response))) {
      await cache.delete(url);
      return null;
    }

    const blob = await response.blob();
    if (blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function getCachedMediaStatus(
  targets: MediaCacheTarget[],
): Promise<{ cached: number; total: number }> {
  if (!isMediaCacheSupported() || targets.length === 0) {
    return { cached: 0, total: targets.length };
  }
  try {
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    const checks = await Promise.all(
      targets.map(async (t) => {
        const candidates = [t.primary, ...(t.fallbacks ?? []), t.fallback].filter(isSafeImageUrl);
        for (const url of candidates) {
          const hit = await cache.match(url);
          if (hit && (await isValidImageResponse(hit))) {
            return true;
          }
        }
        return false;
      }),
    );
    return {
      cached: checks.filter(Boolean).length,
      total: targets.length,
    };
  } catch {
    return { cached: 0, total: targets.length };
  }
}

export async function precacheProgrammeMedia(
  targets: MediaCacheTarget[],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ succeeded: number; failed: number; total: number }> {
  if (!isMediaCacheSupported() || targets.length === 0) {
    return { succeeded: 0, failed: targets.length, total: targets.length };
  }

  const cache = await window.caches.open(MEDIA_CACHE_NAME);
  let done = 0;
  let succeeded = 0;
  let failed = 0;
  const total = targets.length;
  let cursor = 0;

  const fetchAndCacheOne = async (target: MediaCacheTarget): Promise<boolean> => {
    if (!isSafeImageUrl(target.primary)) return false;
    const existing = await cache.match(target.primary);
    if (existing) {
      if (await isValidImageResponse(existing)) {
        return true;
      }
      await cache.delete(target.primary);
    }

    const rawCandidates = [target.primary, ...(target.fallbacks ?? []), target.fallback];
    const candidates: string[] = [];
    const seen = new Set<string>();
    for (const candidate of rawCandidates) {
      if (!isSafeImageUrl(candidate) || seen.has(candidate)) continue;
      seen.add(candidate);
      candidates.push(candidate);
    }

    for (const candidateUrl of candidates) {
      if (signal?.aborted) return false;
      try {
        const resp = await fetch(candidateUrl, {
          mode: 'cors',
          credentials: 'omit',
          signal,
        });
        if (await isValidImageResponse(resp)) {
          await cache.put(target.primary, resp.clone());
          return true;
        }
      } catch {
        // Try next candidate
      }
    }
    return false;
  };

  const workerCount = Math.min(3, targets.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < targets.length) {
      if (signal?.aborted) return;
      const idx = cursor++;
      const ok = await fetchAndCacheOne(targets[idx]);
      if (ok) succeeded++;
      else failed++;
      done++;
      onProgress?.(done, total);
    }
  });

  await Promise.all(workers);
  return { succeeded, failed, total };
}

export async function clearMediaCache(): Promise<void> {
  if (!isMediaCacheSupported()) return;
  try {
    await window.caches.delete(MEDIA_CACHE_NAME);
  } catch {
    // Ignore cleanup errors
  }
}
