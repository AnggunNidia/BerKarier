import { useMemo, useState } from 'react';
import { Download, ExternalLink, FilePlus2, Search } from 'lucide-react';
import {
  APPLICATION_STATUSES,
  ApplicationStatus,
  JobApplication,
  UserProfile,
} from '../types/career';
import { exportApplicationsCsv } from '../utils/storage';
import { ApplicationDrawer } from './ApplicationDrawer';
import { SummaryStrip } from './SummaryStrip';

interface TrackerTabProps {
  applications: JobApplication[];
  profile: UserProfile;
  geminiApiKey: string;
  onUpdateApplication: (updated: JobApplication) => void;
  onDeleteApplication: (id: string) => void;
  onGoToAddJob: () => void;
  onLoadSampleData: () => void;
}

type SortOption = 'date-desc' | 'date-asc' | 'score-desc' | 'score-asc';

function getStatusSelectClass(status: ApplicationStatus): string {
  switch (status) {
    case 'Diterima':
    case 'Offering':
      return 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]';
    case 'HR Interview':
    case 'User Interview':
      return 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]';
    case 'Psikotes/Test':
      return 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]';
    case 'Ditolak/Gugur':
      return 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]';
    case 'Applied':
      return 'border-[#D1D5DB] bg-[#F9FAFB] text-[#1F2937]';
    default:
      return 'border-[#E5E7EB] bg-white text-[#4B5563]';
  }
}

export function TrackerTab({
  applications,
  profile,
  geminiApiKey,
  onUpdateApplication,
  onDeleteApplication,
  onGoToAddJob,
  onLoadSampleData,
}: TrackerTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | ApplicationStatus>('Semua');
  const [sortBy, setSortBy] = useState<SortOption>('date-desc');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const selectedJob = useMemo(
    () => applications.find((a) => a.id === selectedJobId) ?? null,
    [applications, selectedJobId]
  );

  const filteredApplications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = applications.filter((item) => {
      if (statusFilter !== 'Semua' && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        item.company.toLowerCase().includes(query) ||
        item.position.toLowerCase().includes(query) ||
        item.source.toLowerCase().includes(query) ||
        item.stopStage.toLowerCase().includes(query) ||
        item.evaluationNotes.toLowerCase().includes(query)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date-desc') return b.appliedDate.localeCompare(a.appliedDate);
      if (sortBy === 'date-asc') return a.appliedDate.localeCompare(b.appliedDate);
      if (sortBy === 'score-desc') return b.match.score - a.match.score;
      return a.match.score - b.match.score;
    });
  }, [applications, searchQuery, statusFilter, sortBy]);

  const handleInlineStatusChange = (job: JobApplication, nextStatus: ApplicationStatus) => {
    const updated: JobApplication = {
      ...job,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    onUpdateApplication(updated);

    if (nextStatus === 'Ditolak/Gugur' && !job.stopStage.trim()) {
      setSelectedJobId(job.id);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <SummaryStrip applications={applications} userName={profile.name} />

      {/* Tracker Section */}
      <section aria-label="Daftar pelacak lamaran kerja" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-serif text-xl font-semibold text-[#1F2937] sm:text-2xl">
              Daftar Lamaran Kerja
            </h1>
            <p className="mt-0.5 text-sm text-[#4B5563]">
              Ketuk lamaran untuk melihat kecocokan keahlian, titik berhenti, dan catatan evaluasi.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportApplicationsCsv(applications)}
              disabled={applications.length === 0}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#1F2937] whitespace-nowrap hover:bg-[#F3F4F6] disabled:opacity-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-col gap-3 rounded-lg border border-[#E5E7EB] bg-white p-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari perusahaan, posisi, atau catatan..."
              className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] py-2 pl-9 pr-3 text-base text-[#1F2937] placeholder:text-[#6B7280] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 md:flex md:items-center md:shrink-0">
            <label htmlFor="status-filter" className="sr-only">
              Filter status
            </label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Semua' | ApplicationStatus)}
              className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:w-auto md:text-sm"
            >
              <option value="Semua">Semua Status ({applications.length})</option>
              {APPLICATION_STATUSES.map((status) => {
                const count = applications.filter((a) => a.status === status).length;
                return (
                  <option key={status} value={status}>
                    {status} ({count})
                  </option>
                );
              })}
            </select>

            <label htmlFor="sort-order" className="sr-only">
              Urutkan berdasarkan
            </label>
            <select
              id="sort-order"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:w-auto md:text-sm"
            >
              <option value="date-desc">Tanggal Terbaru</option>
              <option value="date-asc">Tanggal Terlama</option>
              <option value="score-desc">Skor Tertinggi</option>
              <option value="score-asc">Skor Terendah</option>
            </select>
          </div>
        </div>

        {/* Empty / Filtered Empty States */}
        {applications.length === 0 ? (
          <div className="rounded-lg border border-[#E5E7EB] bg-white px-5 py-10 text-center sm:px-6 sm:py-12">
            <p className="font-serif text-lg font-medium text-[#1F2937]">
              Belum ada lamaran yang dicatat
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#4B5563]">
              Mulai tambahkan lowongan melalui Quick Job Clipper, RSS Feed gratis, atau Smart Search Launcher.
            </p>
            <div className="mt-5 flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={onGoToAddJob}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E]"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Lowongan Pertama</span>
              </button>
              <button
                type="button"
                onClick={onLoadSampleData}
                className="min-h-[44px] rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937]"
              >
                Muat Contoh Data
              </button>
            </div>
          </div>
        ) : filteredApplications.length === 0 ? (
          <div className="rounded-lg border border-[#E5E7EB] bg-white px-5 py-10 text-center">
            <p className="text-sm font-medium text-[#1F2937]">
              Tidak ada lamaran yang cocok dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('Semua');
              }}
              className="mt-3 min-h-[44px] rounded-md border border-[#E5E7EB] px-4 py-2 text-sm font-medium text-[#1E3A8A] hover:bg-[#F3F4F6]"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <>
            {/* MOBILE VIEW (< 768px): Compact Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {filteredApplications.map((job) => {
                const scoreTone =
                  job.match.score >= 70
                    ? 'text-[#065F46]'
                    : job.match.score >= 40
                    ? 'text-[#1E3A8A]'
                    : 'text-[#6B7280]';

                return (
                  <article
                    key={job.id}
                    className="rounded-lg border border-[#E5E7EB] bg-white p-4 space-y-3"
                  >
                    {/* Top Meta + Score Row */}
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6B7280]">
                      <div className="flex min-w-0 items-center gap-1.5 truncate">
                        <span className="font-mono tabular-nums">{job.appliedDate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{job.source || 'Lainnya'}</span>
                      </div>
                      <span className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${scoreTone}`}>
                        {job.match.score}% Cocok
                      </span>
                    </div>

                    {/* Position & Company */}
                    <button
                      type="button"
                      onClick={() => setSelectedJobId(job.id)}
                      className="block w-full text-left"
                    >
                      <h2 className="font-serif text-base font-semibold leading-snug text-[#1F2937]">
                        {job.position}
                      </h2>
                      <p className="mt-0.5 text-sm text-[#4B5563]">
                        {job.company}
                        {job.location ? ` · ${job.location}` : ''}
                      </p>
                    </button>

                    {/* Direct Inline Status Picker (16px font, 44px touch target) */}
                    <div>
                      <label
                        htmlFor={`mobile-status-${job.id}`}
                        className="mb-1 block text-[11px] font-medium text-[#6B7280]"
                      >
                        Status Terakhir
                      </label>
                      <select
                        id={`mobile-status-${job.id}`}
                        value={job.status}
                        onChange={(e) =>
                          handleInlineStatusChange(job, e.target.value as ApplicationStatus)
                        }
                        className={`min-h-[44px] w-full rounded-md border px-3 py-2 text-base font-medium focus:outline-none ${getStatusSelectClass(
                          job.status
                        )}`}
                      >
                        {APPLICATION_STATUSES.map((st) => (
                          <option key={st} value={st} className="bg-white text-[#1F2937]">
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Stop Stage & Evaluation Notes */}
                    {(job.stopStage || job.evaluationNotes) && (
                      <div className="rounded-md border border-[#F3F4F6] bg-[#FAFAFA] px-3 py-2 text-xs space-y-1">
                        {job.stopStage && (
                          <p className="font-medium text-[#991B1B]">
                            Berhenti: {job.stopStage}
                          </p>
                        )}
                        {job.evaluationNotes && (
                          <p className="line-clamp-2 leading-relaxed text-[#4B5563]">
                            {job.evaluationNotes}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Full-width thumb action row */}
                    <div className={`grid gap-2 pt-0.5 ${job.url ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      <button
                        type="button"
                        onClick={() => setSelectedJobId(job.id)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-sm font-medium text-[#1F2937] active:bg-[#F3F4F6]"
                      >
                        Detail & Evaluasi
                      </button>
                      {job.url && (
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#1E3A8A] bg-white px-3 py-2 text-sm font-medium text-[#1E3A8A] active:bg-[#1E3A8A]/5"
                        >
                          <span>Buka Lowongan</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* DESKTOP VIEW (>= 768px): Classic Editorial Table */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-xs font-medium text-[#6B7280]">
                    <th className="px-4 py-3 font-medium">Tanggal Apply</th>
                    <th className="px-4 py-3 font-medium">Perusahaan & Posisi</th>
                    <th className="px-4 py-3 font-medium">Sumber</th>
                    <th className="px-4 py-3 text-right font-medium">Skor Kecocokan</th>
                    <th className="px-4 py-3 font-medium">Status Terakhir</th>
                    <th className="px-4 py-3 font-medium">Titik Berhenti & Catatan Evaluasi</th>
                    <th className="px-4 py-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredApplications.map((job) => {
                    const scoreTone =
                      job.match.score >= 70
                        ? 'text-[#065F46]'
                        : job.match.score >= 40
                        ? 'text-[#1E3A8A]'
                        : 'text-[#6B7280]';

                    return (
                      <tr
                        key={job.id}
                        className="group transition-colors hover:bg-[#FAFAFA]"
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-xs tabular-nums text-[#4B5563]">
                          {job.appliedDate}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedJobId(job.id)}
                            className="text-left group-hover:text-[#1E3A8A]"
                          >
                            <div className="font-semibold text-[#1F2937] group-hover:text-[#1E3A8A]">
                              {job.position}
                            </div>
                            <div className="mt-0.5 text-xs text-[#4B5563]">
                              {job.company}
                              {job.location ? ` · ${job.location}` : ''}
                            </div>
                          </button>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top text-xs text-[#4B5563]">
                          {job.source || 'Lainnya'}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                          <div className={`font-mono text-sm font-medium tabular-nums ${scoreTone}`}>
                            {job.match.score}%
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#6B7280]">
                            {job.match.matchedSkills.length}/
                            {job.match.matchedSkills.length + job.match.missingSkills.length} skill
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <select
                            aria-label={`Ubah status untuk ${job.position} di ${job.company}`}
                            value={job.status}
                            onChange={(e) =>
                              handleInlineStatusChange(job, e.target.value as ApplicationStatus)
                            }
                            className={`rounded border px-2.5 py-1 text-xs font-medium focus:outline-none ${getStatusSelectClass(
                              job.status
                            )}`}
                          >
                            {APPLICATION_STATUSES.map((st) => (
                              <option key={st} value={st} className="bg-white text-[#1F2937]">
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="max-w-[280px] px-4 py-3.5 align-top">
                          {job.stopStage ? (
                            <p className="text-xs font-medium text-[#991B1B]">
                              Berhenti: {job.stopStage}
                            </p>
                          ) : null}
                          {job.evaluationNotes ? (
                            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#4B5563]">
                              {job.evaluationNotes}
                            </p>
                          ) : !job.stopStage ? (
                            <button
                              type="button"
                              onClick={() => setSelectedJobId(job.id)}
                              className="text-xs text-[#6B7280] underline decoration-[#D1D5DB] underline-offset-2 hover:text-[#1E3A8A]"
                            >
                              + Catat evaluasi
                            </button>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedJobId(job.id)}
                            className="rounded border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-medium text-[#1F2937] hover:border-[#1E3A8A] hover:text-[#1E3A8A] transition-colors"
                          >
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <ApplicationDrawer
        job={selectedJob}
        profile={profile}
        geminiApiKey={geminiApiKey}
        onClose={() => setSelectedJobId(null)}
        onSave={onUpdateApplication}
        onDelete={onDeleteApplication}
      />
    </div>
  );
}
