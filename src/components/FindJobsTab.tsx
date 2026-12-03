import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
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
  UserProfile,
} from '../types/career';
import { analyzeJobWithGemini } from '../utils/gemini';
import {
  calculateKeywordMatch,
  extractSkillsFromText,
  parseJobPostingOffline,
  parseUserSkills,
} from '../utils/matcher';
import { fetchPresetOrCustomFeed, parseRssXmlString } from '../utils/rss';

interface FindJobsTabProps {
  profile: UserProfile;
  geminiApiKey: string;
  initialSubTab?: 'clipper' | 'launcher' | 'rss';
  onAddApplication: (job: JobApplication) => void;
  onGoToProfile: () => void;
}

type TimeRange = '24h' | '7d' | 'all';
type WorkMode = 'all' | 'remote';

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

export function FindJobsTab({
  profile,
  geminiApiKey,
  initialSubTab = 'launcher',
  onAddApplication,
  onGoToProfile,
}: FindJobsTabProps) {
  const [subTab, setSubTab] = useState<'launcher' | 'rss' | 'clipper'>(initialSubTab);

  // 1. Smart Job Search Launcher State
  const [searchRole, setSearchRole] = useState(
    profile.targetRole.split('/')[0]?.trim() || 'Data Analyst'
  );
  const [searchLocation, setSearchLocation] = useState(
    profile.preferredLocation.split('/')[0]?.trim() || 'Jakarta'
  );
  const [timeRange, setTimeRange] = useState<TimeRange>('7d');
  const [workMode, setWorkMode] = useState<WorkMode>('all');
  const [copiedDork, setCopiedDork] = useState(false);

  // 2. RSS Feed Reader State
  const [selectedPresetId, setSelectedPresetId] = useState<string>(RSS_PRESETS[0].id);
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const [rssItems, setRssItems] = useState<RssJobItem[]>([]);
  const [rssFilter, setRssFilter] = useState('');
  const [rssLoading, setRssLoading] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);
  const [showManualXml, setShowManualXml] = useState(false);
  const [manualXmlText, setManualXmlText] = useState('');
  const [savedRssIds, setSavedRssIds] = useState<Record<string, boolean>>({});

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

  // --- Launcher URL Builders ---
  const launcherLinks = useMemo(() => {
    const role = searchRole.trim() || 'Software Engineer';
    const loc = searchLocation.trim() || 'Indonesia';
    const isRemote = workMode === 'remote';

    const linkedInTime = timeRange === '24h' ? 'r86400' : timeRange === '7d' ? 'r604800' : '';
    const linkedInParams = new URLSearchParams({
      keywords: role,
      location: loc,
    });
    if (linkedInTime) linkedInParams.set('f_TPR', linkedInTime);
    if (isRemote) linkedInParams.set('f_WT', '2');

    const roleSlug = role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const locSlug = loc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const jsDateRange = timeRange === '24h' ? '?daterange=1' : timeRange === '7d' ? '?daterange=7' : '';
    const jobStreetUrl = `https://id.jobstreet.com/id/${roleSlug}-jobs${loc ? `/in-${locSlug}` : ''}${jsDateRange}`;

    const glintsParams = new URLSearchParams({
      keyword: role,
      country: 'ID',
      locationName: loc,
    });
    if (isRemote) glintsParams.set('jobTypes', 'REMOTE');

    const kalibrrUrl = `https://www.kalibrr.com/id-ID/home/te/${encodeURIComponent(roleSlug)}${
      loc ? `/loc/${encodeURIComponent(locSlug)}` : ''
    }`;

    const googleTbs = timeRange === '24h' ? '&tbs=qdr:d' : timeRange === '7d' ? '&tbs=qdr:w' : '';
    const dorkQuery = `"${role}" ${isRemote ? '"Remote"' : `"${loc}"`} (site:linkedin.com/jobs OR site:jobstreet.co.id OR site:glints.com OR site:kalibrr.com)`;
    const googleDorkUrl = `https://www.google.com/search?q=${encodeURIComponent(dorkQuery)}${googleTbs}`;
    const googleJobsUrl = `https://www.google.com/search?q=${encodeURIComponent(
      `${role} ${isRemote ? 'remote' : loc} lowongan kerja`
    )}&ibp=htl;jobs${googleTbs}`;

    return {
      dorkQuery,
      portals: [
        {
          name: 'LinkedIn Jobs',
          desc: timeRange === '24h' ? 'Filter 24 jam terakhir' : timeRange === '7d' ? 'Filter 7 hari terakhir' : 'Semua rentang waktu',
          url: `https://www.linkedin.com/jobs/search/?${linkedInParams.toString()}`,
        },
        {
          name: 'JobStreet Indonesia',
          desc: 'Pencarian langsung berdasarkan posisi & lokasi',
          url: jobStreetUrl,
        },
        {
          name: 'Glints Indonesia',
          desc: isRemote ? 'Filter pekerjaan remote' : 'Lowongan startup & korporasi',
          url: `https://glints.com/id/opportunities/jobs/explore?${glintsParams.toString()}`,
        },
        {
          name: 'Kalibrr',
          desc: 'Pencarian posisi terfilter di Kalibrr',
          url: kalibrrUrl,
        },
        {
          name: 'Google Jobs',
          desc: 'Agregator lowongan lintas portal',
          url: googleJobsUrl,
        },
        {
          name: 'Google Dorking Multi-Portal',
          desc: 'Pencarian presisi di 4 portal sekaligus',
          url: googleDorkUrl,
        },
      ],
    };
  }, [searchRole, searchLocation, timeRange, workMode]);

  const handleCopyDork = async () => {
    try {
      await navigator.clipboard.writeText(launcherLinks.dorkQuery);
      setCopiedDork(true);
      setTimeout(() => setCopiedDork(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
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
        if (!url) {
          throw new Error('Masukkan URL RSS feed kustom terlebih dahulu.');
        }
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
    setSavedRssIds((prev) => ({ ...prev, [item.id]: true }));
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
      // Automatic fallback to keyword parser if Gemini request fails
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

    // Reset clipper cleanly with feedback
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
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5E7EB] pb-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-[#1F2937]">
            Cari & Tambah Lowongan
          </h1>
          <p className="mt-0.5 text-sm text-[#4B5563]">
            Tiga metode gratis tanpa scraper berbayar untuk menemukan lowongan dan menghitung kecocokan keahlianmu.
          </p>
        </div>

        {/* Clean Segmented Sub-Navigation */}
        <div
          role="tablist"
          aria-label="Metode pencarian dan tambah lowongan"
          className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F3F4F6] p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'launcher'}
            onClick={() => setSubTab('launcher')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'launcher'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Search Launcher</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'rss'}
            onClick={() => setSubTab('rss')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'rss'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <Rss className="h-3.5 w-3.5" aria-hidden="true" />
            <span>RSS Feed Reader</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'clipper'}
            onClick={() => setSubTab('clipper')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'clipper'
                ? 'bg-white text-[#1F2937] shadow-xs'
                : 'text-[#4B5563] hover:text-[#1F2937]'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quick Job Clipper</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: SMART JOB SEARCH LAUNCHER */}
      {subTab === 'launcher' && (
        <section aria-label="Smart Job Search Launcher" className="space-y-6">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                Smart Job Search Launcher
              </h2>
              <p className="mt-0.5 text-sm text-[#4B5563]">
                Buat tautan pencarian terfilter ke portal kerja utama dan Google Dorking tanpa perlu login API berbayar.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="launcher-role" className="block text-xs font-medium text-[#4B5563]">
                  Posisi / Kata Kunci
                </label>
                <input
                  id="launcher-role"
                  type="text"
                  value={searchRole}
                  onChange={(e) => setSearchRole(e.target.value)}
                  placeholder="Misal: Data Analyst"
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="launcher-loc" className="block text-xs font-medium text-[#4B5563]">
                  Lokasi
                </label>
                <input
                  id="launcher-loc"
                  type="text"
                  value={searchLocation}
                  onChange={(e) => setSearchLocation(e.target.value)}
                  placeholder="Misal: Jakarta / Bandung"
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="launcher-time" className="block text-xs font-medium text-[#4B5563]">
                  Rentang Waktu Lowongan
                </label>
                <select
                  id="launcher-time"
                  value={timeRange}
                  onChange={(e) => setTimeRange(e.target.value as TimeRange)}
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                >
                  <option value="24h">24 Jam Terakhir</option>
                  <option value="7d">7 Hari Terakhir</option>
                  <option value="all">Semua Waktu</option>
                </select>
              </div>

              <div>
                <label htmlFor="launcher-mode" className="block text-xs font-medium text-[#4B5563]">
                  Tipe Kerja
                </label>
                <select
                  id="launcher-mode"
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                >
                  <option value="all">Semua Tipe (On-site / Hybrid / Remote)</option>
                  <option value="remote">Khusus Remote</option>
                </select>
              </div>
            </div>

            {/* Generated Portal Buttons */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {launcherLinks.portals.map((portal) => (
                <a
                  key={portal.name}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-3 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3.5 transition-colors hover:border-[#1E3A8A] hover:bg-white"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F2937] group-hover:text-[#1E3A8A]">
                      {portal.name}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[#6B7280]">{portal.desc}</div>
                  </div>
                  <ExternalLink
                    className="h-4 w-4 shrink-0 text-[#6B7280] group-hover:text-[#1E3A8A]"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>

            {/* Google Dork Query Preview */}
            <div className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#4B5563]">Query Google Dorking Otomatis</p>
                <button
                  type="button"
                  onClick={handleCopyDork}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  {copiedDork ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salin Query</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-xs text-[#1F2937]">
                {launcherLinks.dorkQuery}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white px-5 py-4">
            <p className="text-sm text-[#4B5563]">
              Sudah menemukan lowongan yang cocok dari portal di atas? Salin teks deskripsinya dan tempel di Quick Job Clipper.
            </p>
            <button
              type="button"
              onClick={() => setSubTab('clipper')}
              className="rounded-md border border-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-[#1E3A8A] whitespace-nowrap hover:bg-[#1E3A8A]/5"
            >
              Buka Quick Job Clipper
            </button>
          </div>
        </section>
      )}

      {/* SECTION 2: RSS FEED READER */}
      {subTab === 'rss' && (
        <section aria-label="RSS Feed Reader Gratis" className="space-y-5">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                  RSS Feed Reader (Gratis)
                </h2>
                <p className="mt-0.5 text-sm text-[#4B5563]">
                  Ambil daftar lowongan publik dan langsung hitung kecocokan terhadap keahlian profilmu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualXml((v) => !v)}
                className="self-start text-xs font-medium text-[#1E3A8A] underline underline-offset-2 hover:text-[#172E6E] sm:self-auto"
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
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                    className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                  />
                </div>
              ) : (
                <div className="md:col-span-5 flex items-end">
                  <p className="text-xs leading-relaxed text-[#6B7280] pb-2">
                    {RSS_PRESETS.find((p) => p.id === selectedPresetId)?.description}
                  </p>
                </div>
              )}

              <div className="md:col-span-2 flex items-end">
                <button
                  type="button"
                  disabled={rssLoading}
                  onClick={handleFetchRss}
                  className="w-full rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E] disabled:opacity-60"
                >
                  {rssLoading ? 'Memuat...' : 'Ambil Feed'}
                </button>
              </div>
            </div>

            {showManualXml && (
              <div className="space-y-2 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-4">
                <label htmlFor="manual-xml" className="block text-xs font-medium text-[#1F2937]">
                  Tempel Konten XML RSS/Atom (jika situs target memblokir proxy CORS)
                </label>
                <textarea
                  id="manual-xml"
                  rows={4}
                  value={manualXmlText}
                  onChange={(e) => setManualXmlText(e.target.value)}
                  placeholder="<rss><channel><item>...</item></channel></rss>"
                  className="w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-xs text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleParseManualXml}
                  className="rounded-md border border-[#1E3A8A] bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#1E3A8A]/5"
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
                  className="w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-sm text-[#1F2937] sm:w-72 focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div className="divide-y divide-[#E5E7EB] overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
                {rssScoredItems.map(({ item, requiredSkills, match }) => {
                  const isSaved = Boolean(savedRssIds[item.id]);
                  return (
                    <article key={item.id} className="p-4 sm:p-5 space-y-3 hover:bg-[#FAFAFA] transition-colors">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                            <span>{item.source}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.location}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.publishedAt}</span>
                          </div>
                          <h3 className="mt-1 font-serif text-lg font-semibold text-[#1F2937]">
                            {item.title}
                          </h3>
                          <p className="text-sm font-medium text-[#4B5563]">{item.company}</p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div
                              className={`font-mono text-lg font-semibold tabular-nums ${
                                match.score >= 70
                                  ? 'text-[#065F46]'
                                  : match.score >= 40
                                  ? 'text-[#1E3A8A]'
                                  : 'text-[#6B7280]'
                              }`}
                            >
                              {match.score}%
                            </div>
                            <div className="text-[11px] text-[#6B7280]">Kecocokan</div>
                          </div>
                        </div>
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-[#4B5563]">
                        {item.descriptionText}
                      </p>

                      {(match.matchedSkills.length > 0 || match.missingSkills.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {match.matchedSkills.slice(0, 5).map((s) => (
                            <span
                              key={`m-${s}`}
                              className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#065F46]"
                            >
                              {s}
                            </span>
                          ))}
                          {match.missingSkills.slice(0, 4).map((s) => (
                            <span
                              key={`g-${s}`}
                              className="rounded border border-[#E5E7EB] bg-[#F3F4F6] px-2 py-0.5 text-[11px] text-[#4B5563]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isSaved ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5 text-xs font-medium text-[#065F46]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tersimpan di Tracker</span>
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveRssItem(item, requiredSkills, match, 'Wishlist')}
                              className="inline-flex items-center gap-1 rounded-md bg-[#1E3A8A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#172E6E]"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Simpan ke Wishlist</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveRssItem(item, requiredSkills, match, 'Applied')}
                              className="rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6]"
                            >
                              Tandai Applied
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleSendRssToClipper(item)}
                          className="rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#4B5563] hover:text-[#1E3A8A]"
                        >
                          Analisis di Clipper
                        </button>

                        {item.link && (
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#1E3A8A] hover:underline"
                          >
                            <span>Buka Lowongan</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: QUICK JOB CLIPPER */}
      {subTab === 'clipper' && (
        <section aria-label="Quick Job Clipper" className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left column: Raw Paste Box */}
          <div className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-5 sm:p-6 space-y-4">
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
                className="rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-medium text-[#4B5563] hover:text-[#1E3A8A]"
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
                rows={10}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Tempel seluruh deskripsi lowongan di sini (posisi, nama perusahaan, kualifikasi, lokasi)..."
                className="w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-3 text-sm leading-relaxed text-[#1F2937] placeholder:text-[#6B7280] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={clipLoading}
                onClick={() => runClipperAnalysis(false)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E] disabled:opacity-60"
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
                  className="rounded-md border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937]"
                >
                  Mode Kata Kunci Offline
                </button>
              )}
            </div>

            {!geminiApiKey.trim() && (
              <p className="text-xs text-[#6B7280]">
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

          {/* Right column: Extracted Result & Match Calculator Form */}
          <form
            onSubmit={handleSaveClippedJob}
            className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#1F2937]">
                  Hasil Ekstraksi & Skor Kecocokan
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Anda dapat meninjau atau mengisi kolom di bawah secara manual sebelum menyimpan.
                </p>
              </div>
              {hasAnalyzedDraft && draftMatch && (
                <div className="text-right shrink-0">
                  <span
                    className={`font-mono text-2xl font-semibold tabular-nums ${
                      draftMatch.score >= 70
                        ? 'text-[#065F46]'
                        : draftMatch.score >= 40
                        ? 'text-[#1E3A8A]'
                        : 'text-[#4B5563]'
                    }`}
                  >
                    {draftMatch.score}%
                  </span>
                  <div className="text-[11px] text-[#6B7280]">Skor Kecocokan</div>
                </div>
              )}
            </div>

            {draftMatch && (
              <div className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-3">
                <div>
                  <p className="mb-1.5 text-xs font-medium text-[#065F46]">
                    Skill yang Cocok ({draftMatch.matchedSkills.length})
                  </p>
                  {draftMatch.matchedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {draftMatch.matchedSkills.map((s) => (
                        <span
                          key={s}
                          className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#065F46]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6B7280]">Belum ada kata kunci skill yang cocok langsung.</p>
                  )}
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-medium text-[#92400E]">
                    Skill yang Belum Ada ({draftMatch.missingSkills.length})
                  </p>
                  {draftMatch.missingSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {draftMatch.missingSkills.map((s) => (
                        <span
                          key={s}
                          className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#92400E]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6B7280]">Semua skill yang terdeteksi sudah ada di profilmu.</p>
                  )}
                </div>

                {draftMatch.aiAdvice && (
                  <p className="border-t border-[#E5E7EB] pt-2.5 text-xs leading-relaxed text-[#4B5563]">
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
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Sumber Lowongan</label>
                <select
                  value={JOB_SOURCES.includes(draftSource as typeof JOB_SOURCES[number]) ? draftSource : 'Lainnya'}
                  onChange={(e) => setDraftSource(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B5563]">Status Awal</label>
                <select
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value as ApplicationStatus)}
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                  className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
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
                  className="text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  Hitung Ulang Skor
                </button>
              </div>
              <input
                type="text"
                value={draftSkillsInput}
                onChange={(e) => setDraftSkillsInput(e.target.value)}
                placeholder="SQL, Python, Tableau, Excel"
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Ringkasan Singkat</label>
              <textarea
                rows={2}
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                placeholder="Ringkasan peran atau poin penting lowongan..."
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-sm text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-[#E5E7EB] pt-4">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#064E3B] transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Simpan ke Tracker</span>
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
