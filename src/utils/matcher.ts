import { COMMON_SKILL_DICTIONARY, SKILL_SYNONYMS } from '../data/defaults';
import { JobSource, MatchAnalysis, UserProfile } from '../types/career';

export function parseUserSkills(skillsText: string): string[] {
  return skillsText
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textContainsTerm(haystackLower: string, term: string): boolean {
  const normalized = term.trim().toLowerCase();
  if (!normalized) return false;
  const variants = [normalized, ...(SKILL_SYNONYMS[normalized] ?? [])];

  return variants.some((variant) => {
    if (variant.length <= 2 || /[^a-z0-9\s]/i.test(variant)) {
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(variant)}([^a-z0-9]|$)`, 'i');
      return pattern.test(haystackLower);
    }
    const pattern = new RegExp(`\\b${escapeRegex(variant)}\\b`, 'i');
    return pattern.test(haystackLower);
  });
}

function userHasSkill(userSkills: string[], userProfileBlobLower: string, requiredSkill: string): boolean {
  const reqLower = requiredSkill.trim().toLowerCase();
  if (!reqLower) return false;

  const reqVariants = [reqLower, ...(SKILL_SYNONYMS[reqLower] ?? [])];

  for (const userSkill of userSkills) {
    const uLower = userSkill.toLowerCase();
    const uVariants = [uLower, ...(SKILL_SYNONYMS[uLower] ?? [])];

    const directOverlap = reqVariants.some((rv) =>
      uVariants.some((uv) => uv === rv || (rv.length >= 4 && uv.includes(rv)) || (uv.length >= 4 && rv.includes(uv)))
    );
    if (directOverlap) return true;
  }

  return reqVariants.some((rv) => textContainsTerm(userProfileBlobLower, rv));
}

export function extractSkillsFromText(text: string, userSkills: string[] = []): string[] {
  const haystackLower = text.toLowerCase();
  const candidates = new Map<string, string>();

  for (const skill of COMMON_SKILL_DICTIONARY) {
    candidates.set(skill.toLowerCase(), skill);
  }
  for (const skill of userSkills) {
    const trimmed = skill.trim();
    if (trimmed && !candidates.has(trimmed.toLowerCase())) {
      candidates.set(trimmed.toLowerCase(), trimmed);
    }
  }

  const found: string[] = [];
  for (const [, displayLabel] of candidates.entries()) {
    if (textContainsTerm(haystackLower, displayLabel)) {
      found.push(displayLabel);
    }
  }

  return found;
}

export function calculateKeywordMatch(
  profile: UserProfile,
  requiredSkills: string[],
  rawDescription: string,
  positionTitle = ''
): MatchAnalysis {
  const userSkills = parseUserSkills(profile.skillsText);
  const userProfileBlobLower = `${profile.skillsText} ${profile.experienceSummary} ${profile.targetRole} ${profile.education}`.toLowerCase();

  let targetSkills = requiredSkills.map((s) => s.trim()).filter(Boolean);
  if (targetSkills.length === 0) {
    targetSkills = extractSkillsFromText(`${positionTitle}\n${rawDescription}`, userSkills);
  }

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of targetSkills) {
    if (userHasSkill(userSkills, userProfileBlobLower, req)) {
      if (!matchedSkills.some((m) => m.toLowerCase() === req.toLowerCase())) {
        matchedSkills.push(req);
      }
    } else {
      if (!missingSkills.some((m) => m.toLowerCase() === req.toLowerCase())) {
        missingSkills.push(req);
      }
    }
  }

  // Secondary context score: role keywords & experience overlap
  const targetRoleWords = profile.targetRole
    .toLowerCase()
    .split(/[\s/,&-]+/)
    .filter((w) => w.length >= 3);
  const jobBlobLower = `${positionTitle} ${rawDescription}`.toLowerCase();

  let roleOverlapRatio = 0;
  if (targetRoleWords.length > 0) {
    const hits = targetRoleWords.filter((w) => jobBlobLower.includes(w)).length;
    roleOverlapRatio = hits / targetRoleWords.length;
  }

  let score = 0;
  if (targetSkills.length > 0) {
    const skillRatio = matchedSkills.length / targetSkills.length;
    score = Math.round(skillRatio * 82 + roleOverlapRatio * 18);
  } else {
    // Fallback text token overlap when no explicit skills detected
    const userTokens = new Set(
      `${profile.skillsText} ${profile.targetRole} ${profile.experienceSummary}`
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .filter((t) => t.length >= 3)
    );
    const jobTokens = new Set(
      jobBlobLower
        .split(/[^a-z0-9+#.]+/)
        .filter((t) => t.length >= 3)
    );
    let overlap = 0;
    userTokens.forEach((t) => {
      if (jobTokens.has(t)) overlap += 1;
    });
    const denom = Math.max(6, Math.min(userTokens.size, 18));
    score = Math.min(92, Math.round((overlap / denom) * 100));
  }

  score = Math.max(0, Math.min(100, score));

  return {
    score,
    matchedSkills,
    missingSkills,
    method: 'keyword',
  };
}

export interface ParsedJobPosting {
  company: string;
  position: string;
  source: JobSource | string;
  location: string;
  summary: string;
  qualifications: string[];
  requiredSkills: string[];
}

export function detectSourceFromText(text: string): JobSource | string {
  const lower = text.toLowerCase();
  if (lower.includes('linkedin.com') || lower.includes('linkedin')) return 'LinkedIn';
  if (lower.includes('jobstreet')) return 'JobStreet';
  if (lower.includes('glints')) return 'Glints';
  if (lower.includes('kalibrr')) return 'Kalibrr';
  if (lower.includes('remoteok')) return 'RemoteOK';
  if (lower.includes('weworkremotely')) return 'WeWorkRemotely';
  if (lower.includes('remotive')) return 'Remotive';
  if (lower.includes('instagram') || lower.includes('@loker') || lower.includes('telegram') || lower.includes('whatsapp')) {
    return 'Instagram / Komunitas';
  }
  return 'Lainnya';
}

export function parseJobPostingOffline(rawText: string, profile: UserProfile): ParsedJobPosting {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let company = '';
  let position = '';
  let location = '';

  for (const line of lines.slice(0, 15)) {
    const companyMatch = line.match(/^(?:perusahaan|company|pt\.?|klien)\s*[:\-]\s*(.+)$/i);
    if (companyMatch && !company) {
      company = companyMatch[1].trim();
      continue;
    }
    const posMatch = line.match(/^(?:posisi|position|role|jabatan|lowongan|hiring)\s*[:\-]\s*(.+)$/i);
    if (posMatch && !position) {
      position = posMatch[1].trim();
      continue;
    }
    const locMatch = line.match(/^(?:lokasi|location|penempatan|work\s*mode)\s*[:\-]\s*(.+)$/i);
    if (locMatch && !location) {
      location = locMatch[1].trim();
    }
  }

  // Heuristic for LinkedIn / JobStreet pasted headers ("Role at Company" or first 2 lines)
  if (!position && lines.length > 0) {
    const first = lines[0];
    const atMatch = first.match(/^(.+?)\s+(?:at|di|@)\s+(.+)$/i);
    if (atMatch) {
      position = atMatch[1].trim();
      if (!company) company = atMatch[2].trim();
    } else {
      position = first.replace(/^\[.*?\]\s*/, '').slice(0, 80);
    }
  }

  if (!company && lines.length > 1) {
    const second = lines[1];
    if (!/^(kualifikasi|persyaratan|requirements|qualifications|deskripsi|tentang|lokasi)/i.test(second) && second.length <= 70) {
      company = second;
    }
  }

  if (!location) {
    const locInline = rawText.match(/\b(Jakarta(?:\s+(?:Selatan|Barat|Pusat|Timur|Utara))?|Bandung|Surabaya|Yogyakarta|Bali|Tangerang|Bekasi|Remote|Hybrid|WFH|WFO)\b/i);
    if (locInline) location = locInline[0];
  }

  // Extract bullet-style qualifications
  const bulletLines = lines
    .filter((l) => /^([-•*▪‣]|\d+[.)])\s+/.test(l))
    .map((l) => l.replace(/^([-•*▪‣]|\d+[.)])\s+/, '').trim())
    .filter((l) => l.length >= 8 && l.length <= 180)
    .slice(0, 6);

  const userSkills = parseUserSkills(profile.skillsText);
  const requiredSkills = extractSkillsFromText(rawText, userSkills);

  const summarySource = lines
    .filter((l) => l.length > 25 && !/^([-•*▪‣]|\d+[.)])\s+/.test(l))
    .slice(0, 3)
    .join(' ');
  const summary = summarySource
    ? summarySource.slice(0, 260) + (summarySource.length > 260 ? '...' : '')
    : 'Lowongan diekstrak menggunakan pencocokan kata kunci lokal.';

  return {
    company: company || 'Perusahaan Belum Terdeteksi',
    position: position || 'Posisi Belum Terdeteksi',
    source: detectSourceFromText(rawText),
    location: location || 'Tidak disebutkan',
    summary,
    qualifications: bulletLines,
    requiredSkills,
  };
}
