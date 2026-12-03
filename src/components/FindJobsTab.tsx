import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  ExternalLink,
  Plus,
  Rss,
  Search,
  Sparkles,
} from 'lucide-react';
import { RSS_PRESETS } from '../data/defaults';
import {
  ApplicationStatus,
  JOB_SOURCES,
  JobApplication,
  MatchAnalysis,
  RssFeedPreset,
  RssJobItem,
  SearchJobResult,
  UserProfile,
} from '../types/career';
import { analyzeJobWithGemini } from '../utils/gemini';
import { SearchScope, searchLiveJobs } from '../utils/jobSearch';
import {
  calculateKeywordMatch,
  extractSkillsFromText,
  parseJobPostingOffline,
  parseUserSkills,
} from '../utils/matcher';
import { fetchPresetOrCustomFeed, parseRssXmlString } from '../utils/rss';
import { JobDetailDraftModal } from './JobDetailDraftModal';

interface FindJobsTabProps {
  profile: UserProfile;
  geminiApiKey: string;
  savedApplications: JobApplication[];
  initialSubTab?: 'search' | 'clipper' | 'rss';
  onAddApplication: (job: JobApplication) => void;
  onGoToTracker: () => void;
  onGoToProfile: () => void;
}

type MinScoreFilter = 0 | 50 | 75;

const SAMPLE_CLIP_TEXT = `Lowongan: Product Data Analyst - PT Karya Digital Nusantara (Jakarta Selatan / Hybrid)
Sumber: LinkedIn

Tentang Peran:
Kami mencari Product Data Analyst untuk mengolah data perilaku pengguna aplikasi mobile dan mendukung keputusan tim produk.

Kualifikasi:
- Minimal 1 tahun pengalaman sebagai Data Analyst atau Business Intelligence
- Menguasai SQL tingkat lanjut dan Python (Pandas)
- Berpengalaman membuat dashboard di Looker Studio atau Tableau
- Memahami dasar Statistik dan A/B Testing
- Nilai tambah jika pernah menggunakan Mixpanel atau BigQuery`;

function getMatchTierLabel(score: number): { text: string; colorClass: string } {
  if (score >= 75) {
    return { text: 'Kecocokan tinggi', colorClass: 'text-[#065F46]' };
  }
  if (score >= 50) {
    return { text: 'Kecocokan sedang', colorClass: 'text-[#1E3A8A]' };
  }
  return { text: 'Kecocokan rendah', colorClass: 'text-[#6B7280]' };
}

export function FindJobsTab({
  profile,
  geminiApiKey,
  savedApplications,
  initialSubTab = 'search',
  onAddApplication,
  onGoToTracker,
  onGoToProfile,
}: FindJobsTabProps) {
  const [subTab, setSubTab] = useState<'search' | 'rss' | 'clipper'>(initialSubTab);

  // 1. Live Job Search State (Exact user specification)
  const [searchRole, setSearchRole] = useState(
    profile.targetRole.split('/')[0]?.trim() || 'Data Analyst'
  );
  const [searchLocation, setSearchLocation] = useState(
    profile.preferredLocation.split('/')[0]?.trim() || 'Indonesia'
  );
  const [extraKeywords, setExtraKeywords] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('linkedin');
  const [minScoreFilter, setMinScoreFilter] = useState<MinScoreFilter>(0);

  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchJobResult[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [searchAttempted, setSearchAttempted] = useState(false);
  const [detailModalJob, setDetailModalJob] = useState<SearchJobResult | null>(null);

  // 2. RSS Feed Reader State
  const [selectedPresetId, setSelectedPresetId] = useState<string>(RSS_PRESETS[0].id);
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const [rssItems, setRssItems] = useState<RssJobItem[]>([]);
  const [rssFilter, setRssFilter] = useState('');
  const [rssLoading, setRssLoading] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);
  const [showManualXml, setShowManualXml] = useState(false);
  const [manualXmlText, setManualXmlText] = useState('');

  // 3. Quick Job Clipper State
  const [rawText, setRawText] = useState('');
  const [clipLoading, setClipLoading] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);
  const [clipNotice, setClipNotice] = useState<string | null>(null);

  const [draftCompany, setDraftCompany] = useState('');
  const [draftPosition, setDraftPosition] = useState('');
  const [draftSource, setDraftSource] = useState<string>('LinkedIn');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [draftStatus, setDraftStatus] = useState<ApplicationStatus>('Wishlist');
  const [draftSummary, setDraftSummary] = useState('');
  const [draftQualifications, setDraftQualifications] = useState<string[]>([]);
  const [draftSkillsInput, setDraftSkillsInput] = useState('');
  const [draftMatch, setDraftMatch] = useState<MatchAnalysis | null>(null);
  const [hasAnalyzedDraft, setHasAnalyzedDraft] = useState(false);

  // Track which jobs are already saved in Tracker
  const isJobSaved = (link: string, title: string, company: string) =>
    savedApplications.some(
      (app) =>
        (link && app.url && app.url === link) ||
        (app.position.toLowerCase() === title.toLowerCase() &&
          app.company.toLowerCase() === company.toLowerCase())
    );

  // Run Live Search
  const executeSearch = async (overrideScope?: SearchScope) => {
    const activeScope = overrideScope ?? searchScope;
    setSearchLoading(true);
    setSearchAttempted(true);

    try {
      const response = await searchLiveJobs(
        {
          role: searchRole.trim() || 'Data Analyst',
          location: searchLocation.trim() || 'Indonesia',
          keywords: extraKeywords.trim(),
          scope: activeScope,
        },
        profile,
        geminiApiKey
      );

      setSearchResults(response.results);

      if (response.results.length === 0) {
        setStatusBanner(
          'Belum ditemukan lowongan langsung dari endpoint publik untuk kata kunci ini. Gunakan tautan langsung ke LinkedIn / portal kerja di bawah atau coba kata kunci yang lebih umum.'
        );
      } else if (response.fallbackNotice) {
        setStatusBanner(response.fallbackNotice);
      } else if (response.aiUsed) {
        setStatusBanner(
          `Lowongan berhasil diambil dari ${response.sourceSummary}. Skor kecocokan dianalisis menggunakan Gemini AI.`
        );
      } else {
        setStatusBanner(
          `Lowongan berhasil diambil langsung dari ${response.sourceSummary}. Analisis AI sementara tidak tersedia (menggunakan pencocokan skill otomatis).`
        );
      }
    } catch {
      setStatusBanner(
        'Gagal mengambil daftar lowongan karena pembatasan jaringan. Gunakan tautan langsung di bawah atau Quick Job Clipper.'
      );
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  // Run initial search once when Search sub-tab is opened with empty results
  useEffect(() => {
    if (subTab === 'search' && !searchAttempted) {
      void executeSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch();
  };

  const handleScopeToggle = (nextScope: SearchScope) => {
    setSearchScope(nextScope);
    void executeSearch(nextScope);
  };

  const filteredSearchResults = useMemo(
    () => searchResults.filter((item) => item.match.score >= minScoreFilter),
    [searchResults, minScoreFilter]
  );

  // Direct Portal Links (useful companion when user wants to open native portals directly)
  const directPortalUrls = useMemo(() => {
    const role = [searchRole.trim(), extraKeywords.trim()].filter(Boolean).join(' ') || 'Data Analyst';
    const loc = searchLocation.trim() || 'Indonesia';
    const roleSlug = role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const locSlug = loc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    return {
      linkedin: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
        role
      )}&location=${encodeURIComponent(loc)}&f_TPR=r604800`,
      jobstreet: `https://id.jobstreet.com/id/${roleSlug}-jobs${loc ? `/in-${locSlug}` : ''}?daterange=7`,
      glints: `https://glints.com/id/opportunities/jobs/explore?keyword=${encodeURIComponent(
        role
      )}&country=ID&locationName=${encodeURIComponent(loc)}`,
      kalibrr: `https://www.kalibrr.com/id-ID/home/te/${encodeURIComponent(roleSlug)}${
        loc ? `/loc/${encodeURIComponent(locSlug)}` : ''
      }`,
    };
  }, [searchRole, searchLocation, extraKeywords]);

  const handleSaveSearchJob = (item: SearchJobResult) => {
    if (isJobSaved(item.link, item.title, item.company)) return;
    const now = new Date().toISOString();
    const newJob: JobApplication = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      appliedDate: now.slice(0, 10),
      company: item.company,
      position: item.title,
      source: item.source,
      url: item.link,
      location: `${item.location} (${item.workMode})`,
      status: 'Wishlist',
      stopStage: '',
      evaluationNotes: '',
      rawDescription: item.fullDescription || item.summary,
      summary: item.summary,
      qualifications: [],
      requiredSkills: item.requiredSkills,
      match: item.match,
      createdAt: now,
      updatedAt: now,
    };
    onAddApplication(newJob);
  };

  // --- RSS Handlers ---
  const handleFetchRss = async () => {
    setRssLoading(true);
    setRssError(null);
    try {
      let url = '';
      let kind: RssFeedPreset['kind'] = 'rss-xml';
      let label = 'Feed Kustom';

      if (selectedPresetId === 'custom') {
        url = customFeedUrl.trim();
        if (!url) throw new Error('Masukkan URL RSS feed kustom terlebih dahulu.');
      } else {
        const preset = RSS_PRESETS.find((p) => p.id === selectedPresetId) ?? RSS_PRESETS[0];
        url = preset.url;
        kind = preset.kind;
        label = preset.sourceLabel;
      }

      const items = await fetchPresetOrCustomFeed(url, kind, label);
      setRssItems(items);
      if (items.length === 0) {
        setRssError('Feed berhasil dimuat, tetapi tidak ada daftar lowongan di dalamnya.');
      }
    } catch (err) {
      setRssError(err instanceof Error ? err.message : 'Gagal memuat feed lowongan.');
    } finally {
      setRssLoading(false);
    }
  };

  const handleParseManualXml = () => {
    setRssError(null);
    try {
      const items = parseRssXmlString(manualXmlText, 'RSS Manual');
      setRssItems(items);
      setShowManualXml(false);
    } catch (err) {
      setRssError(err instanceof Error ? err.message : 'XML RSS tidak valid.');
    }
  };

  const rssScoredItems = useMemo(() => {
    const userSkills = parseUserSkills(profile.skillsText);
    const query = rssFilter.trim().toLowerCase();

    return rssItems
      .filter((item) => {
        if (!query) return true;
        return (
          item.title.toLowerCase().includes(query) ||
          item.company.toLowerCase().includes(query) ||
          item.descriptionText.toLowerCase().includes(query) ||
          item.tags.some((t) => t.toLowerCase().includes(query))
        );
      })
      .map((item) => {
        const extracted = extractSkillsFromText(
          `${item.title} ${item.tags.join(' ')} ${item.descriptionText}`,
          userSkills
        );
        const combinedSkills = Array.from(new Set([...item.tags, ...extracted])).slice(0, 12);
        const match = calculateKeywordMatch(profile, combinedSkills, item.descriptionText, item.title);
        return { item, requiredSkills: combinedSkills, match };
      });
  }, [rssItems, rssFilter, profile]);

  const handleSaveRssItem = (
    item: RssJobItem,
    requiredSkills: string[],
    match: MatchAnalysis,
    status: ApplicationStatus
  ) => {
    if (isJobSaved(item.link, item.title, item.company)) return;
    const now = new Date().toISOString();
    const newJob: JobApplication = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      appliedDate: now.slice(0, 10),
      company: item.company,
      position: item.title,
      source: item.source,
      url: item.link,
      location: item.location,
      status,
      stopStage: '',
      evaluationNotes: '',
      rawDescription: item.descriptionText,
      summary: item.descriptionText.slice(0, 260) + (item.descriptionText.length > 260 ? '...' : ''),
      qualifications: [],
      requiredSkills,
      match,
      createdAt: now,
      updatedAt: now,
    };
    onAddApplication(newJob);
  };

  const handleSendRssToClipper = (item: RssJobItem) => {
    setRawText(
      `Posisi: ${item.title}\nPerusahaan: ${item.company}\nLokasi: ${item.location}\nSumber: ${item.source}\n\n${item.descriptionText}`
    );
    setDraftUrl(item.link);
    setSubTab('clipper');
  };

  // --- Quick Job Clipper Handlers ---
  const runClipperAnalysis = async (forceOffline: boolean) => {
    const text = rawText.trim();
    if (!text) {
      setClipError('Tempel teks deskripsi lowongan terlebih dahulu.');
      return;
    }

    setClipError(null);
    setClipNotice(null);
    setClipLoading(true);

    try {
      if (!forceOffline && geminiApiKey.trim()) {
        const aiResult = await analyzeJobWithGemini(geminiApiKey, text, profile);
        setDraftCompany(aiResult.company);
        setDraftPosition(aiResult.position);
        setDraftSource(aiResult.source);
        setDraftLocation(aiResult.location);
        setDraftSummary(aiResult.summary);
        setDraftQualifications(aiResult.qualifications);
        setDraftSkillsInput(aiResult.requiredSkills.join(', '));
        setDraftMatch(aiResult.match);
        setHasAnalyzedDraft(true);
        setClipNotice('Lowongan berhasil dirangkum dan dinilai menggunakan Gemini AI.');
      } else {
        const offline = parseJobPostingOffline(text, profile);
        const match = calculateKeywordMatch(profile, offline.requiredSkills, text, offline.position);
        setDraftCompany(offline.company);
        setDraftPosition(offline.position);
        setDraftSource(offline.source);
        setDraftLocation(offline.location);
        setDraftSummary(offline.summary);
        setDraftQualifications(offline.qualifications);
        setDraftSkillsInput(offline.requiredSkills.join(', '));
        setDraftMatch(match);
        setHasAnalyzedDraft(true);
        setClipNotice(
          geminiApiKey.trim()
            ? 'Dianalisis menggunakan pencocokan kata kunci lokal.'
            : 'Dianalisis otomatis dengan pencocokan kata kunci (mode gratis tanpa API Key).'
        );
      }
    } catch (err) {
      const offline = parseJobPostingOffline(text, profile);
      const match = calculateKeywordMatch(profile, offline.requiredSkills, text, offline.position);
      setDraftCompany(offline.company);
      setDraftPosition(offline.position);
      setDraftSource(offline.source);
      setDraftLocation(offline.location);
      setDraftSummary(offline.summary);
      setDraftQualifications(offline.qualifications);
      setDraftSkillsInput(offline.requiredSkills.join(', '));
      setDraftMatch(match);
      setHasAnalyzedDraft(true);
      const errMsg = err instanceof Error ? err.message : 'Gagal memanggil Gemini API.';
      setClipError(`Gemini AI tidak merespons (${errMsg}). Sistem beralih otomatis ke pencocokan kata kunci.`);
    } finally {
      setClipLoading(false);
    }
  };

  const handleRecalcDraftKeyword = () => {
    const reqSkills = draftSkillsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const match = calculateKeywordMatch(profile, reqSkills, rawText || draftSummary, draftPosition);
    setDraftMatch(match);
    setHasAnalyzedDraft(true);
  };

  const handleSaveClippedJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCompany.trim() || !draftPosition.trim()) {
      setClipError('Nama perusahaan dan posisi wajib diisi sebelum menyimpan.');
      return;
    }

    const reqSkills = draftSkillsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const finalMatch =
      draftMatch ??
      calculateKeywordMatch(profile, reqSkills, rawText || draftSummary, draftPosition);

    const now = new Date().toISOString();
    const newJob: JobApplication = {
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      appliedDate: now.slice(0, 10),
      company: draftCompany.trim(),
      position: draftPosition.trim(),
      source: draftSource || 'Lainnya',
      url: draftUrl.trim(),
      location: draftLocation.trim(),
      status: draftStatus,
      stopStage: '',
      evaluationNotes: '',
      rawDescription: rawText.trim(),
      summary: draftSummary.trim(),
      qualifications: draftQualifications,
      requiredSkills: reqSkills,
      match: finalMatch,
      createdAt: now,
      updatedAt: now,
    };

    onAddApplication(newJob);

    setRawText('');
    setDraftCompany('');
    setDraftPosition('');
    setDraftLocation('');
    setDraftUrl('');
    setDraftSummary('');
    setDraftQualifications([]);
    setDraftSkillsInput('');
    setDraftMatch(null);
    setHasAnalyzedDraft(false);
    setClipError(null);
    setClipNotice(`"${newJob.position}" di ${newJob.company} berhasil disimpan ke Tracker.`);
  };

  return (
    <div className="space-y-5">
      {/* Page Header + Segmented Mode Switch */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-serif text-xl font-semibold text-[#1F2937] sm:text-2xl">
            Pencarian Lowongan
          </h1>
          <p className="mt-0.5 text-sm text-[#4B5563]">
            Cari lowongan terbaru, bandingkan skor kecocokan profil, lalu simpan langsung ke Tracker.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Mode pencarian dan tambah lowongan"
          className="flex w-full overflow-x-auto rounded-lg border border-[#E5E7EB] bg-[#F3F4F6] p-1 md:w-auto md:shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'search'}
            onClick={() => setSubTab('search')}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors md:min-h-[34px] md:flex-initial ${
              subTab === 'search'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pencarian Lowongan</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'rss'}
            onClick={() => setSubTab('rss')}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors md:min-h-[34px] md:flex-initial ${
              subTab === 'rss'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <Rss className="h-3.5 w-3.5" aria-hidden="true" />
            <span>RSS Reader</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'clipper'}
            onClick={() => setSubTab('clipper')}
            className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors md:min-h-[34px] md:flex-initial ${
              subTab === 'clipper'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Job Clipper</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* VIEW 1: PENCARIAN LOWONGAN (EXACT SPECIFICATION)                      */}
      {/* ===================================================================== */}
      {subTab === 'search' && (
        <div className="space-y-4">
          {/* 1. Kotak Filter Pencarian (Search Box) */}
          <form
            onSubmit={handleSearchSubmit}
            className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-5 space-y-4"
          >
            {/* Baris 1: 3 kolom input + 1 tombol Cari di kanan */}
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_1.2fr_auto] md:items-end">
              <div>
                <label htmlFor="search-role" className="block text-xs font-medium text-[#4B5563]">
                  Posisi Target
                </label>
                <input
                  id="search-role"
                  type="text"
                  value={searchRole}
                  onChange={(e) => setSearchRole(e.target.value)}
                  placeholder="Data Analyst"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[40px] md:text-sm"
                />
              </div>

              <div>
                <label htmlFor="search-location" className="block text-xs font-medium text-[#4B5563]">
                  Lokasi
                </label>
                <input
                  id="search-location"
                  type="text"
                  value={searchLocation}
                  onChange={(e) => setSearchLocation(e.target.value)}
                  placeholder="Indonesia"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[40px] md:text-sm"
                />
              </div>

              <div>
                <label htmlFor="search-keywords" className="block text-xs font-medium text-[#4B5563]">
                  Kata Kunci Tambahan (Opsional)
                </label>
                <input
                  id="search-keywords"
                  type="text"
                  value={extraKeywords}
                  onChange={(e) => setExtraKeywords(e.target.value)}
                  placeholder="Contoh: Fintech, B2B, Junior"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[40px] md:text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={searchLoading}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#1E3A8A] px-5 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#172E6E] disabled:opacity-60 transition-colors md:min-h-[40px] md:w-auto"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>{searchLoading ? 'Mencari...' : 'Cari'}</span>
              </button>
            </div>

            {/* Baris 2: Baris Filter Cepat */}
            <div className="flex flex-col justify-between gap-3 border-t border-[#F3F4F6] pt-3.5 sm:flex-row sm:items-center">
              {/* Kiri: Sumber Pencarian Segmented Toggle */}
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-[#4B5563]">Sumber Pencarian:</span>
                <div
                  role="group"
                  aria-label="Sumber Pencarian"
                  className="inline-flex rounded-md border border-[#E5E7EB] bg-[#F3F4F6] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => handleScopeToggle('linkedin')}
                    className={`min-h-[36px] rounded px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors md:min-h-[30px] ${
                      searchScope === 'linkedin'
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-[#4B5563] hover:text-[#1F2937]'
                    }`}
                  >
                    Fokus LinkedIn
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScopeToggle('all-portals')}
                    className={`min-h-[36px] rounded px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors md:min-h-[30px] ${
                      searchScope === 'all-portals'
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-[#4B5563] hover:text-[#1F2937]'
                    }`}
                  >
                    LinkedIn + Portal Lain
                  </button>
                </div>
              </div>

              {/* Kanan: Filter Skor Minimum */}
              <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                <label htmlFor="min-score-filter" className="text-xs font-medium text-[#4B5563] whitespace-nowrap">
                  Filter Skor Minimum:
                </label>
                <select
                  id="min-score-filter"
                  value={minScoreFilter}
                  onChange={(e) => setMinScoreFilter(Number(e.target.value) as MinScoreFilter)}
                  className="min-h-[40px] rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[32px] md:text-xs"
                >
                  <option value={0}>Semua (0%+)</option>
                  <option value={75}>Tinggi (75%+)</option>
                  <option value={50}>Sedang (50%+)</option>
                </select>
              </div>
            </div>
          </form>

          {/* 2. Banner Status Informasi (Alert Bar) */}
          {statusBanner && (
            <div
              role="status"
              className="flex flex-col justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FEFCE8] px-4 py-3 text-xs text-[#854D0E] sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-2 sm:items-center">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] sm:mt-0" aria-hidden="true" />
                <span className="leading-relaxed">{statusBanner}</span>
              </div>
              {!geminiApiKey.trim() && (
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="self-start font-medium text-[#1E3A8A] underline underline-offset-2 whitespace-nowrap sm:self-auto"
                >
                  Atur Gemini AI
                </button>
              )}
            </div>
          )}

          {/* Direct Portal Links strip (clean one-click portal jump for JobStreet, Glints, Kalibrr, LinkedIn) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs">
            <span className="font-medium text-[#6B7280]">Buka pencarian langsung di:</span>
            <a
              href={directPortalUrls.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline"
            >
              <span>LinkedIn</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
            <a
              href={directPortalUrls.jobstreet}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline"
            >
              <span>JobStreet</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
            <a
              href={directPortalUrls.glints}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline"
            >
              <span>Glints</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <span className="text-[#D1D5DB]" aria-hidden="true">·</span>
            <a
              href={directPortalUrls.kalibrr}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#1E3A8A] hover:underline"
            >
              <span>Kalibrr</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>

          {/* 3. Header Daftar Hasil */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs font-medium text-[#4B5563] sm:text-sm">
              Menampilkan{' '}
              <span className="font-mono tabular-nums text-[#1F2937]">{filteredSearchResults.length}</span>{' '}
              dari{' '}
              <span className="font-mono tabular-nums text-[#1F2937]">{searchResults.length}</span>{' '}
              lowongan ditemukan
            </p>
            <button
              type="button"
              onClick={onGoToTracker}
              className="text-xs font-medium text-[#1E3A8A] underline underline-offset-2 hover:text-[#172E6E] sm:text-sm"
            >
              Lihat Tracker ({savedApplications.length})
            </button>
          </div>

          {/* 4. Daftar Kartu Hasil Lowongan (Job Cards) */}
          {searchLoading ? (
            <div className="space-y-3" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-lg border border-[#E5E7EB] bg-white p-5 space-y-3"
                >
                  <div className="flex justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-2/3 rounded bg-[#F3F4F6]" />
                      <div className="h-3 w-1/2 rounded bg-[#F3F4F6]" />
                    </div>
                    <div className="h-7 w-24 rounded bg-[#F3F4F6]" />
                  </div>
                  <div className="h-3 w-full rounded bg-[#F3F4F6]" />
                </div>
              ))}
            </div>
          ) : filteredSearchResults.length === 0 ? (
            <div className="rounded-lg border border-[#E5E7EB] bg-white px-5 py-10 text-center space-y-3">
              <p className="font-serif text-base font-medium text-[#1F2937]">
                {searchResults.length > 0
                  ? 'Tidak ada lowongan yang memenuhi filter skor minimum ini.'
                  : 'Belum ada hasil lowongan yang termuat.'}
              </p>
              <p className="mx-auto max-w-md text-xs text-[#6B7280]">
                {searchResults.length > 0
                  ? 'Turunkan Filter Skor Minimum ke Semua (0%+) untuk melihat seluruh lowongan.'
                  : 'Coba ubah kata kunci pencarian, pilih "LinkedIn + Portal Lain", atau gunakan tautan pencarian langsung di atas lalu tempel deskripsinya di Job Clipper.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {searchResults.length > 0 && minScoreFilter > 0 ? (
                  <button
                    type="button"
                    onClick={() => setMinScoreFilter(0)}
                    className="min-h-[40px] rounded-md border border-[#E5E7EB] px-4 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#F3F4F6]"
                  >
                    Tampilkan Semua (0%+)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSubTab('clipper')}
                    className="min-h-[40px] rounded-md bg-[#1E3A8A] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#172E6E]"
                  >
                    Tempel Lowongan di Job Clipper
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSearchResults.map((item) => {
                const saved = isJobSaved(item.link, item.title, item.company);
                const tier = getMatchTierLabel(item.match.score);

                return (
                  <article
                    key={item.id}
                    className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-5 space-y-3.5 transition-colors hover:border-[#D1D5DB]"
                  >
                    {/* Pojok Kiri Atas & Pojok Kanan Atas */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 space-y-1">
                        {/* Baris 1: Judul Posisi (tebal gelap) diikuti Nama Perusahaan (reguler) */}
                        <h2 className="text-base leading-snug text-[#1F2937]">
                          <span className="font-semibold text-[#111827]">{item.title}</span>{' '}
                          <span className="font-normal text-[#4B5563]">· {item.company}</span>
                        </h2>

                        {/* Baris 2: Keterangan Sumber & Detail */}
                        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6B7280]">
                          <span className="font-semibold text-[#1F2937]">{item.source}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.location}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.workMode}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.postedLabel}</span>
                        </p>
                      </div>

                      {/* Pojok Kanan Atas: Angka besar monospace + sub-teks */}
                      <div className="flex items-baseline justify-between border-t border-[#F3F4F6] pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right shrink-0">
                        <div className={`font-mono text-lg font-semibold tabular-nums sm:text-xl ${tier.colorClass}`}>
                          {item.match.score}% Cocok
                        </div>
                        <div className="text-[11px] text-[#6B7280]">{tier.text}</div>
                      </div>
                    </div>

                    {/* Baris Tengah: Kiri Ringkasan, Kanan 3 Tombol Sejajar */}
                    <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                      <p className="flex-1 text-sm leading-relaxed text-[#4B5563]">
                        {item.summary}
                      </p>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:shrink-0">
                        {/* 1. Detail & Draf */}
                        <button
                          type="button"
                          onClick={() => setDetailModalJob(item)}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2937] whitespace-nowrap hover:bg-[#F3F4F6] transition-colors sm:min-h-[38px]"
                        >
                          Detail &amp; Draf
                        </button>

                        {/* 2. Buka & Apply ↗ */}
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2 text-xs font-medium text-[#1E3A8A] whitespace-nowrap hover:bg-[#DBEAFE] transition-colors sm:min-h-[38px]"
                        >
                          <span>Buka &amp; Apply</span>
                          <span aria-hidden="true">↗</span>
                        </a>

                        {/* 3. Simpan -> ✓ Tersimpan */}
                        {saved ? (
                          <button
                            type="button"
                            disabled
                            className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md bg-[#065F46] px-4 py-2 text-xs font-medium text-white whitespace-nowrap sm:col-span-1 sm:min-h-[38px]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tersimpan</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSaveSearchJob(item)}
                            className="col-span-2 inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#1F2937] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#111827] transition-colors sm:col-span-1 sm:min-h-[38px]"
                          >
                            Simpan
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Baris Bawah (Footer Kartu): Cocok & Gap */}
                    <div className="border-t border-[#F3F4F6] pt-2.5 text-xs leading-relaxed text-[#4B5563]">
                      <span className="mr-4 inline-block">
                        <strong className="font-semibold text-[#065F46]">Cocok:</strong>{' '}
                        <span className="text-[#1F2937]">
                          {item.match.matchedSkills.length > 0
                            ? item.match.matchedSkills.join(', ')
                            : '—'}
                        </span>
                      </span>
                      <span className="inline-block">
                        <strong className="font-semibold text-[#92400E]">Gap:</strong>{' '}
                        <span>
                          {item.match.missingSkills.length > 0
                            ? item.match.missingSkills.join(', ')
                            : 'Tidak ada'}
                        </span>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: RSS FEED READER                                               */}
      {/* ===================================================================== */}
      {subTab === 'rss' && (
        <section aria-label="RSS Feed Reader Gratis" className="space-y-5">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-4">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                  RSS Feed Reader (Gratis)
                </h2>
                <p className="mt-0.5 text-sm text-[#4B5563]">
                  Ambil daftar lowongan dari RSS publik atau URL kustom dan langsung hitung kecocokan terhadap profilmu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualXml((v) => !v)}
                className="inline-flex min-h-[40px] items-center self-start text-xs font-medium text-[#1E3A8A] underline underline-offset-2 hover:text-[#172E6E] sm:self-auto"
              >
                {showManualXml ? 'Tutup Input XML Manual' : 'Tempel XML RSS Manual'}
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-5">
                <label htmlFor="rss-preset" className="block text-xs font-medium text-[#4B5563]">
                  Pilih Sumber Feed Publik
                </label>
                <select
                  id="rss-preset"
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                >
                  {RSS_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                  <option value="custom">URL Feed RSS Kustom...</option>
                </select>
              </div>

              {selectedPresetId === 'custom' ? (
                <div className="md:col-span-5">
                  <label htmlFor="rss-custom-url" className="block text-xs font-medium text-[#4B5563]">
                    URL RSS / Atom Feed
                  </label>
                  <input
                    id="rss-custom-url"
                    type="url"
                    value={customFeedUrl}
                    onChange={(e) => setCustomFeedUrl(e.target.value)}
                    placeholder="https://contoh-portal.com/jobs.rss"
                    className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                  />
                </div>
              ) : (
                <div className="md:col-span-5 flex items-end">
                  <p className="text-xs leading-relaxed text-[#6B7280] md:pb-2">
                    {RSS_PRESETS.find((p) => p.id === selectedPresetId)?.description}
                  </p>
                </div>
              )}

              <div className="md:col-span-2 flex items-end">
                <button
                  type="button"
                  disabled={rssLoading}
                  onClick={handleFetchRss}
                  className="min-h-[44px] w-full rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E] disabled:opacity-60 md:min-h-[38px]"
                >
                  {rssLoading ? 'Memuat...' : 'Ambil Feed'}
                </button>
              </div>
            </div>

            {showManualXml && (
              <div className="space-y-3 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-4">
                <label htmlFor="manual-xml" className="block text-xs font-medium text-[#1F2937]">
                  Tempel Konten XML RSS/Atom (jika situs target memblokir proxy CORS)
                </label>
                <textarea
                  id="manual-xml"
                  rows={4}
                  value={manualXmlText}
                  onChange={(e) => setManualXmlText(e.target.value)}
                  placeholder="<rss><channel><item>...</item></channel></rss>"
                  className="w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:text-xs"
                />
                <button
                  type="button"
                  onClick={handleParseManualXml}
                  className="min-h-[44px] w-full rounded-md border border-[#1E3A8A] bg-white px-3 py-2 text-sm font-medium text-[#1E3A8A] hover:bg-[#1E3A8A]/5 sm:w-auto sm:text-xs md:min-h-[36px]"
                >
                  Proses XML Manual
                </button>
              </div>
            )}

            {rssError && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
                {rssError}
              </div>
            )}
          </div>

          {rssItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <p className="text-sm font-medium text-[#1F2937]">
                  Menampilkan <span className="font-mono tabular-nums">{rssScoredItems.length}</span> lowongan
                </p>
                <input
                  type="search"
                  value={rssFilter}
                  onChange={(e) => setRssFilter(e.target.value)}
                  placeholder="Saring judul, perusahaan, atau skill..."
                  className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] sm:w-72 focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
                />
              </div>

              <div className="space-y-3">
                {rssScoredItems.map(({ item, requiredSkills, match }) => {
                  const isSaved = isJobSaved(item.link, item.title, item.company);
                  const tier = getMatchTierLabel(match.score);

                  return (
                    <article
                      key={item.id}
                      className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-5 space-y-3.5"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base leading-snug text-[#1F2937]">
                            <span className="font-semibold">{item.title}</span>{' '}
                            <span className="font-normal text-[#4B5563]">· {item.company}</span>
                          </h3>
                          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#6B7280]">
                            <span className="font-semibold text-[#1F2937]">{item.source}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.location}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.publishedAt}</span>
                          </p>
                        </div>
                        <div className="flex items-baseline justify-between border-t border-[#F3F4F6] pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right shrink-0">
                          <div className={`font-mono text-lg font-semibold tabular-nums ${tier.colorClass}`}>
                            {match.score}% Cocok
                          </div>
                          <div className="text-[11px] text-[#6B7280]">{tier.text}</div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <p className="line-clamp-2 flex-1 text-sm leading-relaxed text-[#4B5563]">
                          {item.descriptionText}
                        </p>

                        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSendRssToClipper(item)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6] sm:min-h-[38px]"
                          >
                            Detail &amp; Draf
                          </button>

                          {item.link && (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2 text-xs font-medium text-[#1E3A8A] hover:bg-[#DBEAFE] sm:min-h-[38px]"
                            >
                              <span>Buka &amp; Apply</span>
                              <span aria-hidden="true">↗</span>
                            </a>
                          )}

                          {isSaved ? (
                            <button
                              type="button"
                              disabled
                              className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md bg-[#065F46] px-4 py-2 text-xs font-medium text-white sm:col-span-1 sm:min-h-[38px]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Tersimpan</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSaveRssItem(item, requiredSkills, match, 'Wishlist')}
                              className="col-span-2 inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#1F2937] px-4 py-2 text-xs font-medium text-white hover:bg-[#111827] sm:col-span-1 sm:min-h-[38px]"
                            >
                              Simpan
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-[#F3F4F6] pt-2.5 text-xs leading-relaxed text-[#4B5563]">
                        <span className="mr-4 inline-block">
                          <strong className="font-semibold text-[#065F46]">Cocok:</strong>{' '}
                          <span className="text-[#1F2937]">
                            {match.matchedSkills.length > 0 ? match.matchedSkills.join(', ') : '—'}
                          </span>
                        </span>
                        <span className="inline-block">
                          <strong className="font-semibold text-[#92400E]">Gap:</strong>{' '}
                          <span>
                            {match.missingSkills.length > 0 ? match.missingSkills.join(', ') : 'Tidak ada'}
                          </span>
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: QUICK JOB CLIPPER                                             */}
      {/* ===================================================================== */}
      {subTab === 'clipper' && (
        <section aria-label="Quick Job Clipper" className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                  Quick Job Clipper
                </h2>
                <p className="mt-0.5 text-xs text-[#4B5563]">
                  Tempel teks lowongan dari LinkedIn, JobStreet, Instagram, atau grup loker.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_CLIP_TEXT)}
                className="min-h-[36px] rounded border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1 text-xs font-medium text-[#4B5563] hover:text-[#1E3A8A]"
              >
                Isi Contoh Teks
              </button>
            </div>

            <div>
              <label htmlFor="clipper-textarea" className="sr-only">
                Teks lowongan kerja
              </label>
              <textarea
                id="clipper-textarea"
                rows={9}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Tempel seluruh deskripsi lowongan di sini (posisi, nama perusahaan, kualifikasi, lokasi)..."
                className="w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-3 text-base leading-relaxed text-[#1F2937] placeholder:text-[#6B7280] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:text-sm"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <button
                type="button"
                disabled={clipLoading}
                onClick={() => runClipperAnalysis(false)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E] disabled:opacity-60 sm:w-auto"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {clipLoading
                    ? 'Menganalisis...'
                    : geminiApiKey.trim()
                    ? 'Ekstrak dengan Gemini AI'
                    : 'Ekstrak & Hitung Kecocokan'}
                </span>
              </button>

              {geminiApiKey.trim() && (
                <button
                  type="button"
                  disabled={clipLoading}
                  onClick={() => runClipperAnalysis(true)}
                  className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937] sm:w-auto"
                >
                  Mode Kata Kunci Offline
                </button>
              )}
            </div>

            {!geminiApiKey.trim() && (
              <p className="text-xs leading-relaxed text-[#6B7280]">
                Mode aktif: <span className="font-medium text-[#1F2937]">Pencocokan Kata Kunci Otomatis (Gratis)</span>.{' '}
                Ingin ekstraksi AI yang lebih fleksibel?{' '}
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="font-medium text-[#1E3A8A] underline underline-offset-2"
                >
                  Pasang Gemini API Key gratis
                </button>
                .
              </p>
            )}

            {clipError && (
              <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                {clipError}
              </div>
            )}

            {clipNotice && (
              <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-[#065F46]">
                {clipNotice}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveClippedJob}
            className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-semibold text-[#1F2937]">
                  Hasil Ekstraksi &amp; Skor Kecocokan
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Tinjau atau isi manual kolom di bawah sebelum menyimpan.
                </p>
              </div>
              {hasAnalyzedDraft && draftMatch && (
                <div className="text-right shrink-0">
                  <span
                    className={`font-mono text-2xl font-semibold tabular-nums ${
                      draftMatch.score >= 75
                        ? 'text-[#065F46]'
                        : draftMatch.score >= 50
                        ? 'text-[#1E3A8A]'
                        : 'text-[#4B5563]'
                    }`}
                  >
                    {draftMatch.score}%
                  </span>
                  <div className="text-[11px] text-[#6B7280]">Cocok</div>
                </div>
              )}
            </div>

            {draftMatch && (
              <div className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-2.5 text-xs">
                <div>
                  <strong className="font-semibold text-[#065F46]">Cocok: </strong>
                  <span className="text-[#1F2937]">
                    {draftMatch.matchedSkills.length > 0
                      ? draftMatch.matchedSkills.join(', ')
                      : 'Belum ada kata kunci skill yang cocok langsung'}
                  </span>
                </div>
                <div>
                  <strong className="font-semibold text-[#92400E]">Gap: </strong>
                  <span className="text-[#4B5563]">
                    {draftMatch.missingSkills.length > 0
                      ? draftMatch.missingSkills.join(', ')
                      : 'Tidak ada'}
                  </span>
                </div>
                {draftMatch.aiAdvice && (
                  <p className="border-t border-[#E5E7EB] pt-2 leading-relaxed text-[#4B5563]">
                    <strong className="font-medium text-[#1F2937]">Saran CV: </strong>
                    {draftMatch.aiAdvice}
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Nama Perusahaan *</label>
                <input
                  type="text"
                  required
                  value={draftCompany}
                  onChange={(e) => setDraftCompany(e.target.value)}
                  placeholder="Contoh: PT Nusantara Pay"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Posisi *</label>
                <input
                  type="text"
                  required
                  value={draftPosition}
                  onChange={(e) => setDraftPosition(e.target.value)}
                  placeholder="Contoh: Data Analyst"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Sumber Lowongan</label>
                <select
                  value={JOB_SOURCES.includes(draftSource as typeof JOB_SOURCES[number]) ? draftSource : 'Lainnya'}
                  onChange={(e) => setDraftSource(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                >
                  {JOB_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Lokasi</label>
                <input
                  type="text"
                  value={draftLocation}
                  onChange={(e) => setDraftLocation(e.target.value)}
                  placeholder="Jakarta / Remote"
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Status Awal</label>
                <select
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value as ApplicationStatus)}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                >
                  <option value="Wishlist">Wishlist (Belum Apply)</option>
                  <option value="Applied">Applied (Sudah Dilamar)</option>
                  <option value="Psikotes/Test">Psikotes/Test</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Link Lowongan (Opsional)</label>
                <input
                  type="url"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#4B5563]">
                  Keahlian yang Diminta (pisahkan koma)
                </label>
                <button
                  type="button"
                  onClick={handleRecalcDraftKeyword}
                  className="min-h-[32px] text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  Hitung Ulang Skor
                </button>
              </div>
              <input
                type="text"
                value={draftSkillsInput}
                onChange={(e) => setDraftSkillsInput(e.target.value)}
                placeholder="SQL, Python, Tableau, Excel"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Ringkasan Singkat</label>
              <textarea
                rows={2}
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                placeholder="Ringkasan peran atau poin penting lowongan..."
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] pt-4">
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#064E3B] transition-colors sm:w-auto"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Simpan ke Tracker</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Detail & Draft Modal */}
      <JobDetailDraftModal
        job={detailModalJob}
        profile={profile}
        geminiApiKey={geminiApiKey}
        isSaved={
          detailModalJob
            ? isJobSaved(detailModalJob.link, detailModalJob.title, detailModalJob.company)
            : false
        }
        onClose={() => setDetailModalJob(null)}
        onSaveToTracker={handleSaveSearchJob}
      />
    </div>
  );
}
