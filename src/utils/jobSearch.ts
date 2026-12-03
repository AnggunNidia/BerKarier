import { GoogleGenAI, Type } from '@google/genai';
import { SearchJobResult, UserProfile } from '../types/career';
import {
  calculateKeywordMatch,
  extractSkillsFromText,
  parseUserSkills,
} from './matcher';

export type SearchScope = 'linkedin' | 'all-portals';

export interface JobSearchParams {
  role: string;
  location: string;
  keywords: string;
  scope: SearchScope;
}

export interface JobSearchResponse {
  results: SearchJobResult[];
  sourceSummary: string;
  aiUsed: boolean;
  fallbackNotice?: string;
}

function stripHtml(html: string): string {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function detectWorkMode(text: string): 'Remote' | 'Hybrid' | 'On-site' {
  const lower = text.toLowerCase();
  if (/\b(remote|wfh|work from home|anywhere)\b/.test(lower)) return 'Remote';
  if (/\bhybrid\b/.test(lower)) return 'Hybrid';
  return 'On-site';
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return 'Baru saja';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const diffMs = Date.now() - parsed.getTime();
  const diffHours = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60)));
  if (diffHours < 24) return `${diffHours} jam yang lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return '1 hari yang lalu';
  if (diffDays < 30) return `${diffDays} hari yang lalu`;
  return parsed.toISOString().slice(0, 10);
}

async function fetchWithTimeout(url: string, timeoutMs = 8500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLinkedInGuestJobs(
  query: string,
  location: string
): Promise<Omit<SearchJobResult, 'match'>[]> {
  const targetUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(
    query
  )}&location=${encodeURIComponent(location || 'Indonesia')}&f_TPR=r604800&start=0`;

  const proxyUrls = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
  ];

  let html = '';
  for (const proxyUrl of proxyUrls) {
    try {
      const res = await fetchWithTimeout(proxyUrl, 7500);
      if (res.ok) {
        const text = await res.text();
        if (text.includes('base-search-card') || text.includes('job-search-card')) {
          html = text;
          break;
        }
      }
    } catch {
      // Try next proxy
    }
  }

  if (!html) return [];

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = Array.from(doc.querySelectorAll('li'));

  const parsed: Omit<SearchJobResult, 'match'>[] = [];
  for (let i = 0; i < cards.length && parsed.length < 12; i++) {
    const card = cards[i];
    const title = card.querySelector('.base-search-card__title')?.textContent?.trim();
    const company = card.querySelector('.base-search-card__subtitle')?.textContent?.trim();
    const loc = card.querySelector('.job-search-card__location')?.textContent?.trim() || location || 'Indonesia';
    const linkEl = card.querySelector('a.base-card__full-link') as HTMLAnchorElement | null;
    const link = linkEl?.getAttribute('href')?.split('?')[0] || 'https://www.linkedin.com/jobs/';
    const timeEl = card.querySelector('time');
    const postedRaw = timeEl?.getAttribute('datetime') || timeEl?.textContent?.trim();

    if (!title || !company) continue;

    const workMode = detectWorkMode(`${title} ${loc}`);
    const fullDescription = `Lowongan ${title} di ${company} (${loc}, ${workMode}) ditemukan melalui LinkedIn Jobs. Klik Buka & Apply untuk membaca deskripsi kualifikasi lengkap dan mengirim lamaran.`;

    parsed.push({
      id: `li-${i}-${title.slice(0, 12)}`,
      title,
      company,
      source: 'LinkedIn',
      location: loc,
      workMode,
      postedLabel: formatRelativeTime(postedRaw),
      link,
      summary: `${title} di ${company} (${loc}). Tersedia melalui pencarian langsung LinkedIn Jobs.`,
      fullDescription,
      requiredSkills: extractSkillsFromText(`${title} ${loc}`),
    });
  }

  return parsed;
}

async function fetchRemotiveJobs(query: string): Promise<Omit<SearchJobResult, 'match'>[]> {
  try {
    const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=12`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return [];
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

    return (data.jobs ?? []).slice(0, 8).map((j) => {
      const cleanDesc = stripHtml(j.description || '');
      const summary = cleanDesc.slice(0, 190).trim() + (cleanDesc.length > 190 ? '...' : '');
      const tags = Array.isArray(j.tags) ? j.tags : [];
      return {
        id: `remotive-${j.id}`,
        title: j.title,
        company: j.company_name,
        source: 'Remotive',
        location: j.candidate_required_location || 'Worldwide',
        workMode: 'Remote' as const,
        postedLabel: formatRelativeTime(j.publication_date),
        link: j.url,
        summary,
        fullDescription: cleanDesc.slice(0, 2200),
        requiredSkills: Array.from(new Set([...tags, ...extractSkillsFromText(`${j.title} ${cleanDesc}`)])).slice(0, 10),
      };
    });
  } catch {
    return [];
  }
}

async function fetchJobicyJobs(query: string): Promise<Omit<SearchJobResult, 'match'>[]> {
  try {
    const cleanTag = query.split(/[\s,]+/)[0] || '';
    const url = `https://jobicy.com/api/v2/remote-jobs?count=15${
      cleanTag ? `&tag=${encodeURIComponent(cleanTag)}` : ''
    }`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        url: string;
        jobTitle: string;
        companyName: string;
        jobGeo?: string;
        pubDate?: string;
        jobExcerpt?: string;
        jobDescription?: string;
        jobIndustry?: string[];
      }>;
    };

    return (data.jobs ?? []).slice(0, 8).map((j) => {
      const cleanDesc = stripHtml(j.jobDescription || j.jobExcerpt || '');
      const summary = cleanDesc.slice(0, 190).trim() + (cleanDesc.length > 190 ? '...' : '');
      return {
        id: `jobicy-${j.id}`,
        title: j.jobTitle,
        company: j.companyName,
        source: 'Jobicy',
        location: j.jobGeo || 'Remote',
        workMode: 'Remote' as const,
        postedLabel: formatRelativeTime(j.pubDate),
        link: j.url,
        summary,
        fullDescription: cleanDesc.slice(0, 2200),
        requiredSkills: extractSkillsFromText(`${j.jobTitle} ${cleanDesc}`),
      };
    });
  } catch {
    return [];
  }
}

async function fetchArbeitnowJobs(query: string): Promise<Omit<SearchJobResult, 'match'>[]> {
  try {
    const res = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api', 8000);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        slug: string;
        company_name: string;
        title: string;
        description: string;
        remote: boolean;
        url: string;
        tags: string[];
        location: string;
        created_at: number;
      }>;
    };
    const tokens = query
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((t) => t.length >= 2);

    const matched = (data.data ?? []).filter((j) => {
      if (tokens.length === 0) return true;
      const blob = `${j.title} ${j.company_name} ${j.tags?.join(' ')} ${j.description}`.toLowerCase();
      return tokens.some((t) => blob.includes(t));
    });

    return matched.slice(0, 6).map((j) => {
      const cleanDesc = stripHtml(j.description || '');
      const summary = cleanDesc.slice(0, 190).trim() + (cleanDesc.length > 190 ? '...' : '');
      const createdIso = j.created_at ? new Date(j.created_at * 1000).toISOString() : undefined;
      return {
        id: `arbeitnow-${j.slug}`,
        title: j.title,
        company: j.company_name,
        source: 'Arbeitnow',
        location: j.location || (j.remote ? 'Remote' : 'Global'),
        workMode: j.remote ? ('Remote' as const) : detectWorkMode(cleanDesc),
        postedLabel: formatRelativeTime(createdIso),
        link: j.url,
        summary,
        fullDescription: cleanDesc.slice(0, 2200),
        requiredSkills: Array.from(
          new Set([...(j.tags || []), ...extractSkillsFromText(`${j.title} ${cleanDesc}`)])
        ).slice(0, 10),
      };
    });
  } catch {
    return [];
  }
}

async function enrichResultsWithGemini(
  apiKey: string,
  items: SearchJobResult[],
  profile: UserProfile
): Promise<SearchJobResult[]> {
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const batch = items.slice(0, 10);

  const payloadForAi = batch.map((item) => ({
    id: item.id,
    title: item.title,
    company: item.company,
    location: item.location,
    snippet: item.summary,
    detectedSkills: item.requiredSkills,
  }));

  const prompt = `Evaluasi kecocokan daftar lowongan berikut terhadap profil kandidat dalam Bahasa Indonesia.

PROFIL KANDIDAT:
- Target Posisi: ${profile.targetRole}
- Keahlian: ${profile.skillsText}
- Pengalaman: ${profile.experienceSummary}

DAFTAR LOWONGAN:
${JSON.stringify(payloadForAi)}

Untuk setiap lowongan, kembalikan:
- id (sama persis dengan input)
- summary (1-2 kalimat ringkasan peran dalam Bahasa Indonesia)
- score (integer 0-100)
- matchedSkills (array skill kandidat yang relevan)
- missingSkills (array skill penting yang diminta/umum untuk peran tersebut tetapi belum ada di profil)
- aiAdvice (1 kalimat saran singkat untuk CV)`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            summary: { type: Type.STRING },
            score: { type: Type.INTEGER },
            matchedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            aiAdvice: { type: Type.STRING },
          },
          required: ['id', 'summary', 'score', 'matchedSkills', 'missingSkills'],
        },
      },
    },
  });

  const text = (response.text ?? '[]').trim();
  const parsed = JSON.parse(text) as Array<{
    id: string;
    summary?: string;
    score?: number;
    matchedSkills?: string[];
    missingSkills?: string[];
    aiAdvice?: string;
  }>;

  const byId = new Map(parsed.map((p) => [p.id, p]));

  return items.map((item) => {
    const aiItem = byId.get(item.id);
    if (!aiItem) return item;
    return {
      ...item,
      summary: aiItem.summary?.trim() || item.summary,
      requiredSkills: Array.from(
        new Set([...(aiItem.matchedSkills ?? []), ...(aiItem.missingSkills ?? [])])
      ),
      match: {
        score: Math.max(0, Math.min(100, Math.round(Number(aiItem.score) || item.match.score))),
        matchedSkills: aiItem.matchedSkills ?? item.match.matchedSkills,
        missingSkills: aiItem.missingSkills ?? item.match.missingSkills,
        method: 'gemini',
        aiAdvice: aiItem.aiAdvice?.trim(),
      },
    };
  });
}

export async function searchLiveJobs(
  params: JobSearchParams,
  profile: UserProfile,
  geminiApiKey: string
): Promise<JobSearchResponse> {
  const combinedQuery = [params.role.trim(), params.keywords.trim()].filter(Boolean).join(' ');
  const userSkills = parseUserSkills(profile.skillsText);

  const rawItems: Omit<SearchJobResult, 'match'>[] = [];
  const activeSources: string[] = [];

  // 1. Try LinkedIn guest jobs
  const linkedInItems = await fetchLinkedInGuestJobs(
    combinedQuery || 'Data Analyst',
    params.location.trim() || 'Indonesia'
  );
  if (linkedInItems.length > 0) {
    rawItems.push(...linkedInItems);
    activeSources.push('LinkedIn');
  }

  // 2. If scope includes other portals OR LinkedIn relay was blocked/empty, fetch free public portals
  if (params.scope === 'all-portals' || linkedInItems.length === 0) {
    const [remotive, jobicy, arbeitnow] = await Promise.all([
      fetchRemotiveJobs(combinedQuery || params.role),
      fetchJobicyJobs(params.role),
      fetchArbeitnowJobs(combinedQuery || params.role),
    ]);

    if (remotive.length > 0) {
      rawItems.push(...remotive);
      activeSources.push('Remotive');
    }
    if (jobicy.length > 0) {
      rawItems.push(...jobicy);
      activeSources.push('Jobicy');
    }
    if (arbeitnow.length > 0) {
      rawItems.push(...arbeitnow);
      activeSources.push('Arbeitnow');
    }
  }

  // Score all results deterministically first
  let scoredResults: SearchJobResult[] = rawItems.map((item) => {
    const skills =
      item.requiredSkills.length > 0
        ? item.requiredSkills
        : extractSkillsFromText(`${item.title} ${item.fullDescription}`, userSkills);

    const match = calculateKeywordMatch(profile, skills, item.fullDescription, item.title);
    return {
      ...item,
      requiredSkills: skills,
      match,
    };
  });

  // Sort by highest match score first
  scoredResults.sort((a, b) => b.match.score - a.match.score);

  let aiUsed = false;
  let aiFallbackError = false;

  if (geminiApiKey.trim() && scoredResults.length > 0) {
    try {
      scoredResults = await enrichResultsWithGemini(geminiApiKey, scoredResults, profile);
      scoredResults.sort((a, b) => b.match.score - a.match.score);
      aiUsed = true;
    } catch {
      aiFallbackError = true;
    }
  }

  const sourceSummary =
    activeSources.length > 0
      ? activeSources.join(', ')
      : params.scope === 'linkedin'
      ? 'LinkedIn'
      : 'Portal Lowongan';

  let fallbackNotice: string | undefined;
  if (linkedInItems.length === 0 && rawItems.length > 0 && params.scope === 'linkedin') {
    fallbackNotice =
      'Akses langsung ke LinkedIn sedang dibatasi oleh jaringan/browser, sehingga hasil ditampilkan dari feed portal terbuka gratis sambil tetap menyediakan tautan pencarian langsung LinkedIn.';
  } else if (aiFallbackError) {
    fallbackNotice = `Lowongan berhasil diambil dari ${sourceSummary}. Analisis AI sementara tidak tersedia (menggunakan pencocokan skill otomatis).`;
  }

  return {
    results: scoredResults,
    sourceSummary,
    aiUsed,
    fallbackNotice,
  };
}
