import { RssFeedPreset, RssJobItem } from '../types/career';

function stripHtml(html: string): string {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function formatIsoDate(dateInput?: string): string {
  if (!dateInput) return new Date().toISOString().slice(0, 10);
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function splitTitleAndCompany(rawTitle: string): { position: string; company: string } {
  const cleaned = rawTitle.trim();
  if (cleaned.includes(': ')) {
    const idx = cleaned.indexOf(': ');
    const left = cleaned.slice(0, idx).trim();
    const right = cleaned.slice(idx + 2).trim();
    if (left.length <= 45 && right.length >= 3) {
      return { company: left, position: right };
    }
  }
  const atMatch = cleaned.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (atMatch) {
    return { position: atMatch[1].trim(), company: atMatch[2].trim() };
  }
  return { position: cleaned, company: 'Lihat Detail Lowongan' };
}

export function parseRssXmlString(xmlText: string, sourceLabel: string): RssJobItem[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'text/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Format XML RSS tidak valid.');
  }

  const items = Array.from(doc.querySelectorAll('item'));
  if (items.length > 0) {
    return items.slice(0, 30).map((item, idx) => {
      const rawTitle = item.querySelector('title')?.textContent?.trim() || 'Lowongan Tanpa Judul';
      const { position, company } = splitTitleAndCompany(rawTitle);
      const link = item.querySelector('link')?.textContent?.trim() || '';
      const pubDate = item.querySelector('pubDate')?.textContent?.trim();
      const descRaw =
        item.querySelector('description')?.textContent ||
        item.getElementsByTagName('content:encoded')[0]?.textContent ||
        '';
      const categories = Array.from(item.querySelectorAll('category'))
        .map((c) => c.textContent?.trim() || '')
        .filter(Boolean);
      const region = item.querySelector('region')?.textContent?.trim() || 'Remote';

      return {
        id: link || `rss-${idx}-${Date.now()}`,
        title: position,
        company,
        location: region,
        source: sourceLabel,
        link,
        publishedAt: formatIsoDate(pubDate),
        descriptionText: stripHtml(descRaw).slice(0, 1800),
        tags: categories.slice(0, 8),
      };
    });
  }

  // Atom <entry> fallback
  const entries = Array.from(doc.querySelectorAll('entry'));
  if (entries.length > 0) {
    return entries.slice(0, 30).map((entry, idx) => {
      const rawTitle = entry.querySelector('title')?.textContent?.trim() || 'Lowongan Tanpa Judul';
      const { position, company } = splitTitleAndCompany(rawTitle);
      const linkEl = entry.querySelector('link');
      const link = linkEl?.getAttribute('href') || linkEl?.textContent?.trim() || '';
      const updated =
        entry.querySelector('published')?.textContent ||
        entry.querySelector('updated')?.textContent ||
        undefined;
      const content =
        entry.querySelector('content')?.textContent ||
        entry.querySelector('summary')?.textContent ||
        '';

      return {
        id: link || `atom-${idx}-${Date.now()}`,
        title: position,
        company,
        location: 'Remote',
        source: sourceLabel,
        link,
        publishedAt: formatIsoDate(updated),
        descriptionText: stripHtml(content).slice(0, 1800),
        tags: [],
      };
    });
  }

  throw new Error('Tidak ditemukan item lowongan di dalam feed XML.');
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPresetOrCustomFeed(
  url: string,
  kind: RssFeedPreset['kind'],
  sourceLabel: string
): Promise<RssJobItem[]> {
  const trimmedUrl = url.trim();
  if (!trimmedUrl) {
    throw new Error('URL feed tidak boleh kosong.');
  }

  if (kind === 'remotive-json') {
    const res = await fetchWithTimeout(trimmedUrl);
    if (!res.ok) throw new Error(`Remotive merespons HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        url: string;
        title: string;
        company_name: string;
        candidate_required_location?: string;
        publication_date?: string;
        description?: string;
        tags?: string[];
      }>;
    };
    return (data.jobs ?? []).slice(0, 30).map((j) => ({
      id: String(j.id),
      title: j.title,
      company: j.company_name,
      location: j.candidate_required_location || 'Remote',
      source: 'Remotive',
      link: j.url,
      publishedAt: formatIsoDate(j.publication_date),
      descriptionText: stripHtml(j.description || '').slice(0, 1800),
      tags: Array.isArray(j.tags) ? j.tags.slice(0, 8) : [],
    }));
  }

  if (kind === 'jobicy-json') {
    const res = await fetchWithTimeout(trimmedUrl);
    if (!res.ok) throw new Error(`Jobicy merespons HTTP ${res.status}`);
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        url: string;
        jobTitle: string;
        companyName: string;
        jobGeo?: string;
        pubDate?: string;
        jobDescription?: string;
        jobExcerpt?: string;
        jobIndustry?: string[];
      }>;
    };
    return (data.jobs ?? []).slice(0, 30).map((j) => ({
      id: String(j.id),
      title: j.jobTitle,
      company: j.companyName,
      location: j.jobGeo || 'Remote',
      source: 'Jobicy',
      link: j.url,
      publishedAt: formatIsoDate(j.pubDate),
      descriptionText: stripHtml(j.jobDescription || j.jobExcerpt || '').slice(0, 1800),
      tags: Array.isArray(j.jobIndustry) ? j.jobIndustry.slice(0, 6) : [],
    }));
  }

  // Standard RSS XML: 1. Direct fetch -> 2. rss2json -> 3. allorigins proxy
  try {
    const directRes = await fetchWithTimeout(trimmedUrl, 7000);
    if (directRes.ok) {
      const text = await directRes.text();
      if (text.includes('<rss') || text.includes('<feed') || text.includes('<item')) {
        return parseRssXmlString(text, sourceLabel);
      }
    }
  } catch {
    // Fallback to CORS-friendly RSS bridges
  }

  try {
    const rss2jsonUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(trimmedUrl)}`;
    const bridgeRes = await fetchWithTimeout(rss2jsonUrl, 9000);
    if (bridgeRes.ok) {
      const json = (await bridgeRes.json()) as {
        status?: string;
        items?: Array<{
          guid?: string;
          link?: string;
          title?: string;
          pubDate?: string;
          description?: string;
          content?: string;
          categories?: string[];
        }>;
      };
      if (json.status === 'ok' && Array.isArray(json.items)) {
        return json.items.slice(0, 30).map((item, idx) => {
          const { position, company } = splitTitleAndCompany(item.title || 'Lowongan');
          return {
            id: item.guid || item.link || `rss2json-${idx}`,
            title: position,
            company,
            location: 'Remote',
            source: sourceLabel,
            link: item.link || '',
            publishedAt: formatIsoDate(item.pubDate),
            descriptionText: stripHtml(item.content || item.description || '').slice(0, 1800),
            tags: Array.isArray(item.categories) ? item.categories.slice(0, 8) : [],
          };
        });
      }
    }
  } catch {
    // Try second CORS proxy
  }

  try {
    const allOriginsUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(trimmedUrl)}`;
    const proxyRes = await fetchWithTimeout(allOriginsUrl, 9000);
    if (proxyRes.ok) {
      const xml = await proxyRes.text();
      return parseRssXmlString(xml, sourceLabel);
    }
  } catch {
    // Let error throw cleanly below
  }

  throw new Error(
    'Feed RSS diblokir oleh CORS atau sedang tidak dapat diakses. Anda dapat memilih feed Remotive/Jobicy atau menempelkan XML RSS secara manual di bawah.'
  );
}
