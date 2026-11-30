import net from 'node:net';

export const ALLOWED_EXTERNAL_HOSTS = [
  'archive.org',
  '*.archive.org',
  'commons.wikimedia.org',
  'upload.wikimedia.org',
  'open.spotify.com',
  'www.youtube.com',
  'youtube.com',
];

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice('::ffff:'.length));
    }
    return false;
  }
  return false;
}

export function hostMatchesAllowlist(hostname: string, allowlist: string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowlist.some((pattern) => {
    const p = pattern.toLowerCase();
    if (p.startsWith('*.')) {
      const suffix = p.slice(1); // .archive.org
      return lower.endsWith(suffix) && lower.length > suffix.length;
    }
    return lower === p;
  });
}

export function validateSafeExternalUrl(
  rawUrl: string,
  allowedHosts: string[] = ALLOWED_EXTERNAL_HOSTS
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Blocked unsupported URL scheme');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    isPrivateOrReservedIp(hostname)
  ) {
    throw new Error('Blocked private or loopback address');
  }

  if (!hostMatchesAllowlist(hostname, allowedHosts)) {
    throw new Error(`Host "${hostname}" is not in the authorized provider allowlist`);
  }

  return parsed;
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  allowedHosts: string[] = ALLOWED_EXTERNAL_HOSTS,
  maxRedirects = 4
): Promise<Response> {
  let currentUrl = validateSafeExternalUrl(rawUrl, allowedHosts).toString();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
      signal: init.signal ?? AbortSignal.timeout(12000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return response;
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateSafeExternalUrl(nextUrl, allowedHosts).toString();
      continue;
    }

    return response;
  }

  throw new Error('Too many redirects while fetching external resource');
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n\x00-\x1f]/g, ' ').trim();
}
