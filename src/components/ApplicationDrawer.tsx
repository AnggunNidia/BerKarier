import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Trash2, X } from 'lucide-react';
import {
  APPLICATION_STATUSES,
  ApplicationStatus,
  JOB_SOURCES,
  JobApplication,
  UserProfile,
} from '../types/career';
import { reanalyzeJobWithGemini } from '../utils/gemini';
import { calculateKeywordMatch } from '../utils/matcher';

interface ApplicationDrawerProps {
  job: JobApplication | null;
  profile: UserProfile;
  geminiApiKey: string;
  onClose: () => void;
  onSave: (updated: JobApplication) => void;
  onDelete: (id: string) => void;
}

const STOP_STAGE_SUGGESTIONS = [
  'Seleksi Administrasi / CV',
  'Psikotes / Online Test',
  'Tes Teknikal',
  'HR Interview',
  'User Interview',
  'Offering / Negosiasi',
];

export function ApplicationDrawer({
  job,
  profile,
  geminiApiKey,
  onClose,
  onSave,
  onDelete,
}: ApplicationDrawerProps) {
  const [draft, setDraft] = useState<JobApplication | null>(job);
  const [skillsInput, setSkillsInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(job);
    setSkillsInput(job ? job.requiredSkills.join(', ') : '');
    setConfirmDelete(false);
    setRecalcNotice(null);
  }, [job]);

  if (!draft) return null;

  const parseSkillsField = (text: string) =>
    text
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleStatusChange = (newStatus: ApplicationStatus) => {
    setDraft((prev) => (prev ? { ...prev, status: newStatus } : prev));
  };

  const handleRecalculateMatch = async (preferGemini: boolean) => {
    if (!draft) return;
    const reqSkills = parseSkillsField(skillsInput);
    const workingJob: JobApplication = {
      ...draft,
      requiredSkills: reqSkills,
    };

    if (preferGemini && geminiApiKey.trim()) {
      setIsRecalculating(true);
      setRecalcNotice(null);
      try {
        const match = await reanalyzeJobWithGemini(geminiApiKey, workingJob, profile);
        setDraft({
          ...workingJob,
          match,
        });
        setRecalcNotice('Skor kecocokan diperbarui menggunakan Gemini AI.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini.';
        const fallback = calculateKeywordMatch(
          profile,
          reqSkills,
          workingJob.rawDescription || workingJob.summary,
          workingJob.position
        );
        setDraft({
          ...workingJob,
          match: fallback,
        });
        setRecalcNotice(`Gemini gagal (${msg}), dihitung ulang dengan pencocokan kata kunci.`);
      } finally {
        setIsRecalculating(false);
      }
      return;
    }

    const match = calculateKeywordMatch(
      profile,
      reqSkills,
      workingJob.rawDescription || workingJob.summary,
      workingJob.position
    );
    setDraft({
      ...workingJob,
      match,
    });
    setRecalcNotice('Skor kecocokan diperbarui berdasarkan kata kunci profil saat ini.');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const reqSkills = parseSkillsField(skillsInput);
    const recalculated =
      draft.match.method === 'keyword'
        ? calculateKeywordMatch(
            profile,
            reqSkills,
            draft.rawDescription || draft.summary,
            draft.position
          )
        : draft.match;

    onSave({
      ...draft,
      requiredSkills: reqSkills,
      match: recalculated,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/35 backdrop-blur-[1px] sm:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl border-t border-[#E5E7EB] bg-white sm:h-full sm:max-h-full sm:max-w-2xl sm:rounded-none sm:border-l sm:border-t-0">
        {/* Mobile sheet drag indicator */}
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#D1D5DB] sm:hidden" aria-hidden="true" />

        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#6B7280]">Detail & Evaluasi Lamaran</p>
            <h2 id="drawer-title" className="mt-0.5 font-serif text-lg font-semibold text-[#1F2937] sm:truncate sm:text-xl">
              {draft.position}
            </h2>
            <p className="text-sm text-[#4B5563]">
              {draft.company}
              {draft.location ? ` · ${draft.location}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail lamaran"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:space-y-6 sm:px-6 sm:py-5">
          {/* Match Score Breakdown */}
          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-medium text-[#6B7280]">
                  Kalkulator Kecocokan Profil ({draft.match.method === 'gemini' ? 'Gemini AI' : 'Kata Kunci'})
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-mono text-2xl font-semibold tabular-nums ${
                      draft.match.score >= 70
                        ? 'text-[#065F46]'
                        : draft.match.score >= 40
                        ? 'text-[#1E3A8A]'
                        : 'text-[#4B5563]'
                    }`}
                  >
                    {draft.match.score}%
                  </span>
                  <span className="text-xs text-[#6B7280]">kecocokan keahlian & posisi</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isRecalculating}
                  onClick={() => handleRecalculateMatch(false)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRecalculating ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Hitung Kata Kunci</span>
                </button>
                {geminiApiKey.trim() && (
                  <button
                    type="button"
                    disabled={isRecalculating}
                    onClick={() => handleRecalculateMatch(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#1E3A8A] bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A8A] hover:bg-[#1E3A8A]/5 disabled:opacity-60"
                  >
                    <span>Analisis Gemini AI</span>
                  </button>
                )}
              </div>
            </div>

            {recalcNotice && (
              <p className="text-xs text-[#4B5563]">{recalcNotice}</p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-[#065F46]">
                  Skill yang Cocok ({draft.match.matchedSkills.length})
                </p>
                {draft.match.matchedSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {draft.match.matchedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-xs font-medium text-[#065F46]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7280]">Belum ada kecocokan skill langsung.</p>
                )}
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-[#92400E]">
                  Skill yang Belum Ada ({draft.match.missingSkills.length})
                </p>
                {draft.match.missingSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {draft.match.missingSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-xs font-medium text-[#92400E]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7280]">Semua skill utama sudah terpenuhi.</p>
                )}
              </div>
            </div>

            {draft.match.aiAdvice && (
              <div className="border-t border-[#E5E7EB] pt-3">
                <p className="text-xs font-medium text-[#1F2937]">Saran Penyesuaian CV (Gemini AI)</p>
                <p className="mt-1 text-xs leading-relaxed text-[#4B5563]">{draft.match.aiAdvice}</p>
              </div>
            )}
          </div>

          {/* Core Editable Fields (16px on mobile) */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Perusahaan</label>
              <input
                type="text"
                required
                value={draft.company}
                onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Posisi</label>
              <input
                type="text"
                required
                value={draft.position}
                onChange={(e) => setDraft({ ...draft, position: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Tanggal Apply</label>
              <input
                type="date"
                value={draft.appliedDate}
                onChange={(e) => setDraft({ ...draft, appliedDate: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 font-mono text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Status Terakhir</label>
              <select
                value={draft.status}
                onChange={(e) => handleStatusChange(e.target.value as ApplicationStatus)}
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              >
                {APPLICATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Sumber Lowongan</label>
              <select
                value={JOB_SOURCES.includes(draft.source as typeof JOB_SOURCES[number]) ? draft.source : 'Lainnya'}
                onChange={(e) => setDraft({ ...draft, source: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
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
                value={draft.location || ''}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                placeholder="Contoh: Jakarta / Remote"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>
          </div>

          {/* URL Lowongan */}
          <div>
            <label className="block text-xs font-medium text-[#4B5563]">Tautan Lowongan (Opsional)</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="url"
                value={draft.url || ''}
                onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                placeholder="https://..."
                className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
              {draft.url && (
                <a
                  href={draft.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[#E5E7EB] px-3 py-2 text-xs font-medium text-[#1E3A8A] whitespace-nowrap shrink-0 hover:bg-[#F3F4F6] md:min-h-[38px]"
                >
                  <span>Buka</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* Titik Berhenti & Catatan Evaluasi */}
          <div className="space-y-3 rounded-lg border border-[#E5E7EB] bg-white p-4">
            <div>
              <label className="block text-xs font-medium text-[#1F2937]">
                Titik Berhenti (Khusus jika proses berhenti / gugur)
              </label>
              <input
                type="text"
                value={draft.stopStage}
                onChange={(e) => setDraft({ ...draft, stopStage: e.target.value })}
                placeholder="Misal: Tes Teknikal SQL, Seleksi CV, User Interview"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {STOP_STAGE_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setDraft({ ...draft, stopStage: suggestion })}
                    className="min-h-[34px] rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937]"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#1F2937]">
                Catatan Evaluasi & Pelajaran yang Didapat
              </label>
              <textarea
                rows={3}
                value={draft.evaluationNotes}
                onChange={(e) => setDraft({ ...draft, evaluationNotes: e.target.value })}
                placeholder="Catat pertanyaan interview, materi tes yang sulit, atau hal yang perlu diperbaiki..."
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base leading-relaxed text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:text-sm"
              />
            </div>
          </div>

          {/* Required Skills & Summary */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#4B5563]">
                Daftar Keahlian yang Diminta Lowongan (pisahkan dengan koma)
              </label>
              <input
                type="text"
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                placeholder="SQL, Python, Tableau, Komunikasi"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B5563]">Ringkasan Lowongan</label>
              <textarea
                rows={3}
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-base leading-relaxed text-[#1F2937] focus:border-[#1E3A8A] focus:outline-none md:text-sm"
              />
            </div>

            {draft.qualifications.length > 0 && (
              <div>
                <p className="text-xs font-medium text-[#4B5563]">Kualifikasi Utama</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#4B5563]">
                  {draft.qualifications.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </form>

        {/* Drawer Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-3.5">
          <div>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2]/60 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hapus</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#991B1B]">Yakin hapus?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(draft.id);
                    onClose();
                  }}
                  className="min-h-[40px] rounded-md bg-[#991B1B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7F1D1D]"
                >
                  Ya
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[40px] rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Batal
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#4B5563] hover:bg-[#F3F4F6]"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E]"
            >
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
