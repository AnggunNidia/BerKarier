import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { EDITORIAL_QUOTES } from '../data/defaults';
import { ApplicationStatus, JobApplication } from '../types/career';
import { KariMascot } from './KariMascot';

interface SummaryStripProps {
  applications: JobApplication[];
  userName: string;
}

const ACTIVE_PROCESS_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Psikotes/Test',
  'HR Interview',
  'User Interview',
  'Offering',
];

const INTERVIEW_REACHED_STATUSES: ApplicationStatus[] = [
  'HR Interview',
  'User Interview',
  'Offering',
  'Diterima',
];

export function SummaryStrip({ applications, userName }: SummaryStripProps) {
  const [quoteOffset, setQuoteOffset] = useState(0);

  const stats = useMemo(() => {
    const total = applications.length;
    const inProcess = applications.filter((a) => ACTIVE_PROCESS_STATUSES.includes(a.status)).length;

    const submitted = applications.filter((a) => a.status !== 'Wishlist');
    const interviewed = submitted.filter(
      (a) =>
        INTERVIEW_REACHED_STATUSES.includes(a.status) ||
        /interview/i.test(a.stopStage)
    );
    const interviewRate =
      submitted.length > 0 ? Math.round((interviewed.length / submitted.length) * 100) : 0;

    const rejectedWithStage = applications.filter(
      (a) => a.status === 'Ditolak/Gugur' && a.stopStage.trim().length > 0
    );
    let topStopStage = 'Belum ada data';
    let topStopCount = 0;

    if (rejectedWithStage.length > 0) {
      const counts = new Map<string, number>();
      for (const item of rejectedWithStage) {
        const key = item.stopStage.trim();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      for (const [stage, count] of counts.entries()) {
        if (count > topStopCount) {
          topStopStage = stage;
          topStopCount = count;
        }
      }
    }

    const rejectedCount = applications.filter((a) => a.status === 'Ditolak/Gugur').length;
    const activeInterviews = applications.filter(
      (a) => a.status === 'HR Interview' || a.status === 'User Interview' || a.status === 'Offering'
    ).length;

    return {
      total,
      submittedCount: submitted.length,
      inProcess,
      interviewRate,
      topStopStage,
      topStopCount,
      rejectedCount,
      activeInterviews,
    };
  }, [applications]);

  const { activeQuote, progressNote, mood } = useMemo(() => {
    let context: 'rejection' | 'interview' | 'progress' | 'general' = 'general';
    let note = 'Mulai catat lowongan incaranmu dan pantau setiap tahapannya dengan tenang.';

    if (stats.activeInterviews > 0) {
      context = 'interview';
      note = `${userName ? `${userName}, saat` : 'Saat'} ini ada ${stats.activeInterviews} proses tahap wawancara atau offering yang aktif. Siapkan catatan pengalaman terbaikmu.`;
    } else if (stats.rejectedCount > 0 && stats.inProcess === 0) {
      context = 'rejection';
      note = `Tercatat ${stats.rejectedCount} lamaran yang gugur. Evaluasi tahap berhenti membantumu memfokuskan latihan pada hal yang paling berdampak.`;
    } else if (stats.rejectedCount > 0) {
      context = 'rejection';
      note = `Meski ada ${stats.rejectedCount} proses yang terhenti, ${stats.inProcess} lamaran lainnya masih berjalan. Terus evaluasi dan jaga ritme belajarmu.`;
    } else if (stats.total > 0) {
      context = 'progress';
      note = `${stats.total} lowongan sudah terdokumentasi rapi (${stats.inProcess} sedang diproses). Konsistensi kecil hari ini membangun peluang besar.`;
    }

    const pool = EDITORIAL_QUOTES.filter((q) => q.context === context);
    const chosenPool = pool.length > 0 ? pool : EDITORIAL_QUOTES;
    const index = (new Date().getDate() + quoteOffset) % chosenPool.length;

    return {
      activeQuote: chosenPool[index],
      progressNote: note,
      mood: context,
    };
  }, [stats, quoteOffset, userName]);

  return (
    <section aria-label="Ringkasan progres dan motivasi" className="space-y-3 sm:space-y-4">
      {/* Compact Editorial Banner with Kari Mascot */}
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white px-4 py-3.5 sm:flex-row sm:items-center sm:px-5 sm:py-4">
        <div className="flex items-start gap-3 sm:items-center sm:gap-4">
          <KariMascot mood={mood} />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#1E3A8A]">Catatan Kari</span>
              <button
                type="button"
                onClick={() => setQuoteOffset((prev) => prev + 1)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-medium text-[#4B5563] whitespace-nowrap hover:bg-[#F3F4F6] hover:text-[#1F2937] transition-colors sm:hidden"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Kutipan lain</span>
              </button>
            </div>
            <p className="font-serif text-sm italic leading-snug text-[#1F2937] sm:text-base sm:leading-relaxed">
              “{activeQuote.text}”
            </p>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              {progressNote}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setQuoteOffset((prev) => prev + 1)}
          className="hidden min-h-[40px] items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-[#4B5563] whitespace-nowrap shrink-0 hover:bg-[#F3F4F6] hover:text-[#1F2937] transition-colors sm:inline-flex"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Kutipan lain</span>
        </button>
      </div>

      {/* 2-column mobile / 4-column desktop hairline summary grid */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#E5E7EB] lg:grid-cols-4">
        <div className="bg-white p-3.5 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Total Lamaran</p>
          <p className="mt-1 font-mono text-xl font-medium tabular-nums text-[#1F2937] sm:mt-1.5 sm:text-2xl">
            {stats.total}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B7280] sm:mt-1 sm:text-xs">
            {stats.submittedCount} sudah dikirim
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Sedang Diproses</p>
          <p className="mt-1 font-mono text-xl font-medium tabular-nums text-[#1E3A8A] sm:mt-1.5 sm:text-2xl">
            {stats.inProcess}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B7280] sm:mt-1 sm:text-xs">
            Applied hingga Offering
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Panggilan Interview</p>
          <p className="mt-1 font-mono text-xl font-medium tabular-nums text-[#065F46] sm:mt-1.5 sm:text-2xl">
            {stats.interviewRate}%
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B7280] sm:mt-1 sm:text-xs">
            Dari lamaran terkirim
          </p>
        </div>

        <div className="bg-white p-3.5 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Sering Gugur di</p>
          <p
            className="mt-1 truncate text-sm font-semibold text-[#1F2937] sm:mt-1.5 sm:text-lg"
            title={stats.topStopStage}
          >
            {stats.topStopStage}
          </p>
          <p className="mt-0.5 text-[11px] text-[#6B7280] sm:mt-1 sm:text-xs">
            {stats.topStopCount > 0 ? `${stats.topStopCount} kali tercatat` : 'Catat evaluasi'}
          </p>
        </div>
      </div>
    </section>
  );
}
