export type AppTab = 'tracker' | 'find' | 'profile';

export type ApplicationStatus =
  | 'Wishlist'
  | 'Applied'
  | 'Psikotes/Test'
  | 'HR Interview'
  | 'User Interview'
  | 'Offering'
  | 'Diterima'
  | 'Ditolak/Gugur';

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Wishlist',
  'Applied',
  'Psikotes/Test',
  'HR Interview',
  'User Interview',
  'Offering',
  'Diterima',
  'Ditolak/Gugur',
];

export type JobSource =
  | 'LinkedIn'
  | 'JobStreet'
  | 'Glints'
  | 'Kalibrr'
  | 'RemoteOK'
  | 'WeWorkRemotely'
  | 'Remotive'
  | 'Jobicy'
  | 'Instagram / Komunitas'
  | 'Website Perusahaan'
  | 'Lainnya';

export const JOB_SOURCES: JobSource[] = [
  'LinkedIn',
  'JobStreet',
  'Glints',
  'Kalibrr',
  'RemoteOK',
  'WeWorkRemotely',
  'Remotive',
  'Jobicy',
  'Instagram / Komunitas',
  'Website Perusahaan',
  'Lainnya',
];

export interface UserProfile {
  name: string;
  targetRole: string;
  education: string;
  skillsText: string; // comma-separated skills
  preferredLocation: string;
  experienceSummary: string;
}

export interface MatchAnalysis {
  score: number; // 0 - 100
  matchedSkills: string[];
  missingSkills: string[];
  method: 'gemini' | 'keyword';
  aiAdvice?: string;
}

export interface JobApplication {
  id: string;
  appliedDate: string; // YYYY-MM-DD
  company: string;
  position: string;
  source: JobSource | string;
  url?: string;
  location?: string;
  status: ApplicationStatus;
  stopStage: string; // e.g. "Tes Teknikal SQL"
  evaluationNotes: string;
  rawDescription: string;
  summary: string;
  qualifications: string[];
  requiredSkills: string[];
  match: MatchAnalysis;
  createdAt: string;
  updatedAt: string;
}

export interface RssFeedPreset {
  id: string;
  name: string;
  sourceLabel: JobSource | string;
  url: string;
  kind: 'remotive-json' | 'jobicy-json' | 'rss-xml';
  description: string;
}

export interface RssJobItem {
  id: string;
  title: string;
  company: string;
  location: string;
  source: string;
  link: string;
  publishedAt: string;
  descriptionText: string;
  tags: string[];
}

export interface EditorialQuote {
  text: string;
  author: string;
  context: 'general' | 'rejection' | 'interview' | 'progress';
}

export interface SearchJobResult {
  id: string;
  title: string;
  company: string;
  source: JobSource | string;
  location: string;
  workMode: 'Remote' | 'Hybrid' | 'On-site';
  postedLabel: string;
  link: string;
  summary: string;
  fullDescription: string;
  requiredSkills: string[];
  match: MatchAnalysis;
}

