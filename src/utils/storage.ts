import { DEFAULT_PROFILE, SAMPLE_APPLICATIONS } from '../data/defaults';
import { JobApplication, UserProfile } from '../types/career';

const STORAGE_KEYS = {
  PROFILE: 'ck_career_profile_v1',
  APPLICATIONS: 'ck_career_applications_v1',
  GEMINI_KEY: 'ck_gemini_api_key_v1',
  INITIALIZED: 'ck_career_initialized_v1',
};

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROFILE);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return { ...DEFAULT_PROFILE, ...parsed };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: UserProfile): void {
  localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(profile));
}

export function loadApplications(): JobApplication[] {
  try {
    const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    const raw = localStorage.getItem(STORAGE_KEYS.APPLICATIONS);
    if (!raw) {
      if (!initialized) {
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
        localStorage.setItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(SAMPLE_APPLICATIONS));
        return SAMPLE_APPLICATIONS;
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JobApplication[]) : [];
  } catch {
    return [];
  }
}

export function saveApplications(apps: JobApplication[]): void {
  localStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
  localStorage.setItem(STORAGE_KEYS.APPLICATIONS, JSON.stringify(apps));
}

export function loadGeminiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  const clean = key.trim();
  if (!clean) {
    localStorage.removeItem(STORAGE_KEYS.GEMINI_KEY);
  } else {
    localStorage.setItem(STORAGE_KEYS.GEMINI_KEY, clean);
  }
}

export interface CareerBackupPayload {
  version: number;
  exportedAt: string;
  profile: UserProfile;
  applications: JobApplication[];
}

export function exportBackupJson(profile: UserProfile, applications: JobApplication[]): void {
  const payload: CareerBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    applications,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `berkarier-backup-${new Date().toISOString().slice(0, 10)}.json`);
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export function exportApplicationsCsv(applications: JobApplication[]): void {
  const headers = [
    'Tanggal Apply',
    'Perusahaan',
    'Posisi',
    'Lokasi',
    'Sumber',
    'Skor Kecocokan (%)',
    'Status Terakhir',
    'Titik Berhenti',
    'Catatan Evaluasi',
    'Skill Cocok',
    'Skill Belum Ada',
    'URL Lowongan',
  ];

  const rows = applications.map((app) =>
    [
      escapeCsvCell(app.appliedDate),
      escapeCsvCell(app.company),
      escapeCsvCell(app.position),
      escapeCsvCell(app.location),
      escapeCsvCell(app.source),
      escapeCsvCell(app.match.score),
      escapeCsvCell(app.status),
      escapeCsvCell(app.stopStage),
      escapeCsvCell(app.evaluationNotes),
      escapeCsvCell(app.match.matchedSkills.join(', ')),
      escapeCsvCell(app.match.missingSkills.join(', ')),
      escapeCsvCell(app.url),
    ].join(',')
  );

  // Add UTF-8 BOM so Excel opens Indonesian characters cleanly
  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `tracker-lamaran-${new Date().toISOString().slice(0, 10)}.csv`);
}

export function parseBackupJson(rawText: string): { profile?: UserProfile; applications: JobApplication[] } {
  const parsed = JSON.parse(rawText) as Partial<CareerBackupPayload> | JobApplication[];
  if (Array.isArray(parsed)) {
    return { applications: parsed };
  }
  if (parsed && Array.isArray(parsed.applications)) {
    return {
      profile: parsed.profile,
      applications: parsed.applications,
    };
  }
  throw new Error('Struktur file JSON tidak dikenali. Gunakan file hasil Export JSON dari aplikasi ini.');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
