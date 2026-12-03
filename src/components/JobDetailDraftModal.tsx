import { useEffect, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import { Check, Copy, ExternalLink, Sparkles, X } from 'lucide-react';
import { SearchJobResult, UserProfile } from '../types/career';

interface JobDetailDraftModalProps {
  job: SearchJobResult | null;
  profile: UserProfile;
  geminiApiKey: string;
  isSaved: boolean;
  onClose: () => void;
  onSaveToTracker: (job: SearchJobResult) => void;
}

function buildOfflineCoverNote(job: SearchJobResult, profile: UserProfile): string {
  const skillsHighlight =
    job.match.matchedSkills.length > 0
      ? job.match.matchedSkills.slice(0, 4).join(', ')
      : profile.skillsText.split(',').slice(0, 3).join(', ');

  return `Yth. Tim Rekrutmen ${job.company},

Perkenalkan, saya ${profile.name || 'Kandidat'} (${profile.education || 'Profesional'}). Saya tertarik melamar posisi ${job.title} yang dibuka melalui ${job.source}.

Berdasarkan kebutuhan posisi tersebut, saya memiliki pengalaman yang relevan di bidang ${skillsHighlight}. ${
    profile.experienceSummary
      ? profile.experienceSummary.slice(0, 180)
      : 'Saya terbiasa bekerja secara terstruktur dan siap berkontribusi bagi tim.'
  }

Terima kasih atas waktu dan kesempatannya. Saya siap berdiskusi lebih lanjut pada tahap berikutnya.

Hormat saya,
${profile.name || 'Kandidat'}`;
}

export function JobDetailDraftModal({
  job,
  profile,
  geminiApiKey,
  isSaved,
  onClose,
  onSaveToTracker,
}: JobDetailDraftModalProps) {
  const [draftNote, setDraftNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (job) {
      setDraftNote(buildOfflineCoverNote(job, profile));
      setCopied(false);
      setAiError(null);
    }
  }, [job, profile]);

  if (!job) return null;

  const handleGenerateAiDraft = async () => {
    if (!geminiApiKey.trim()) return;
    setGeneratingAi(true);
    setAiError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: geminiApiKey.trim() });
      const res = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Buatkan draf pesan lamaran singkat (cover note) dalam Bahasa Indonesia yang sopan, natural, dan profesional (maksimal 130 kata) untuk melamar posisi "${job.title}" di "${job.company}".
Profil pelamar:
- Nama: ${profile.name}
- Pendidikan: ${profile.education}
- Keahlian cocok: ${job.match.matchedSkills.join(', ') || profile.skillsText}
- Ringkasan pengalaman: ${profile.experienceSummary}
Langsung tulis isi pesannya tanpa pembuka penjelasan.`,
      });
      if (res.text?.trim()) {
        setDraftNote(res.text.trim());
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat draf dengan Gemini AI.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draftNote);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 backdrop-blur-[1px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
    >
      <div className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-[#E5E7EB] bg-white sm:max-w-2xl sm:rounded-lg">
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#D1D5DB] sm:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#6B7280]">
              {job.source} · {job.location} · {job.workMode} · {job.postedLabel}
            </p>
            <h2 id="detail-modal-title" className="mt-0.5 font-serif text-lg font-semibold text-[#1F2937] sm:text-xl">
              {job.title}
            </h2>
            <p className="text-sm text-[#4B5563]">{job.company}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal detail"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Match Score & Skills */}
          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#4B5563]">Analisis Kecocokan</span>
              <span
                className={`font-mono text-lg font-semibold tabular-nums ${
                  job.match.score >= 75
                    ? 'text-[#065F46]'
                    : job.match.score >= 50
                    ? 'text-[#1E3A8A]'
                    : 'text-[#6B7280]'
                }`}
              >
                {job.match.score}% Cocok
              </span>
            </div>

            <div className="space-y-1.5 text-xs leading-relaxed">
              <p>
                <strong className="font-semibold text-[#065F46]">Cocok: </strong>
                <span className="text-[#1F2937]">
                  {job.match.matchedSkills.length > 0
                    ? job.match.matchedSkills.join(', ')
                    : 'Belum ada kecocokan langsung'}
                </span>
              </p>
              <p>
                <strong className="font-semibold text-[#92400E]">Gap: </strong>
                <span className="text-[#4B5563]">
                  {job.match.missingSkills.length > 0
                    ? job.match.missingSkills.join(', ')
                    : 'Tidak ada gap skill terdeteksi'}
                </span>
              </p>
              {job.match.aiAdvice && (
                <p className="pt-1 text-[#4B5563]">
                  <strong className="font-semibold text-[#1F2937]">Saran AI: </strong>
                  {job.match.aiAdvice}
                </p>
              )}
            </div>
          </div>

          {/* Description */}
          <div>
            <h3 className="text-xs font-semibold text-[#1F2937]">Ringkasan & Deskripsi Lowongan</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563] whitespace-pre-line">
              {job.fullDescription || job.summary}
            </p>
          </div>

          {/* Editable Cover Note Draft */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="draft-cover-note" className="text-xs font-semibold text-[#1F2937]">
                Draf Pesan Lamaran (Siap Salin ke Email / LinkedIn)
              </label>
              <div className="flex items-center gap-2">
                {geminiApiKey.trim() && (
                  <button
                    type="button"
                    disabled={generatingAi}
                    onClick={handleGenerateAiDraft}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[#1E3A8A] px-2.5 py-1 text-xs font-medium text-[#1E3A8A] hover:bg-[#EFF6FF] disabled:opacity-60"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>{generatingAi ? 'Menyusun...' : 'Buat Draf AI'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyDraft}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#065F46]" aria-hidden="true" />
                      <span className="text-[#065F46]">Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salin Draf</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {aiError && <p className="text-xs text-[#991B1B]">{aiError}</p>}

            <textarea
              id="draft-cover-note"
              rows={7}
              value={draftNote}
              onChange={(e) => setDraftNote(e.target.value)}
              className="w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-base leading-relaxed text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:text-sm"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="grid grid-cols-2 gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex sm:items-center sm:justify-end sm:px-6">
          <a
            href={job.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-sm font-medium text-[#1E3A8A] hover:bg-[#DBEAFE]"
          >
            <span>Buka & Apply</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {isSaved ? (
            <span className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-[#065F46] px-4 py-2 text-sm font-medium text-white">
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Tersimpan</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onSaveToTracker(job)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#1F2937] px-4 py-2 text-sm font-medium text-white hover:bg-[#111827]"
            >
              Simpan ke Tracker
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
