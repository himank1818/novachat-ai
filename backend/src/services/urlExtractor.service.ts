import net from 'node:net';

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
  }
  return false;
}

export function extractFirstExternalUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"')\]]+/i);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isPrivateOrBlockedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function stripHtmlToText(html: string): { title: string; description: string; body: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i) ||
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i);

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: titleMatch?.[1]?.replace(/\s+/g, ' ').trim() || '',
    description: descMatch?.[1]?.replace(/\s+/g, ' ').trim() || '',
    body: cleaned.slice(0, 6000),
  };
}

export async function fetchUrlSummaryContext(rawUrl: string): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isPrivateOrBlockedHost(parsed.hostname)) {
      return null;
    }
  } catch {
    return null;
  }

  const isYouTube =
    /(^|\.)youtube\.com$/i.test(parsed.hostname) || /(^|\.)youtu\.be$/i.test(parsed.hostname);

  try {
    if (isYouTube) {
      const oembedResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (oembedResp.ok) {
        const meta = (await oembedResp.json()) as { title?: string; author_name?: string };
        return `[YouTube Link Context]\nURL: ${parsed.toString()}\nTitle: ${meta.title || 'Unknown'}\nChannel: ${meta.author_name || 'Unknown'}`;
      }
    }

    const resp = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'NovaChat-URL-Reader/1.0',
        Accept: 'text/html,text/plain,application/json',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    const text = (await resp.text()).slice(0, 300_000);

    if (contentType.includes('text/html')) {
      const extracted = stripHtmlToText(text);
      return `[Webpage Context]\nURL: ${parsed.toString()}\nTitle: ${extracted.title}\nDescription: ${extracted.description}\nContent Excerpt:\n${extracted.body}`;
    }

    return `[URL Text Context]\nURL: ${parsed.toString()}\nContent:\n${text.slice(0, 6000)}`;
  } catch {
    return null;
  }
}
