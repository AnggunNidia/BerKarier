import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { EDITORIAL_QUOTES } from '../data/defaults';
import { ApplicationStatus, JobApplication } from '../types/career';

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

    // Find most frequent stopStage among rejected applications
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

  const { activeQuote, progressNote } = useMemo(() => {
    let context: 'rejection' | 'interview' | 'progress' | 'general' = 'general';
    let note = 'Mulai catat lowongan incaranmu dan pantau setiap tahapannya dengan tenang.';

    if (stats.activeInterviews > 0) {
      context = 'interview';
      note = `${userName ? `${userName}, saat` : 'Saat'} ini ada ${stats.activeInterviews} proses tahap wawancara atau offering yang aktif. Siapkan catatan pengalaman terbaikmu.`;
    } else if (stats.rejectedCount > 0 && stats.inProcess === 0) {
      context = 'rejection';
      note = `Tercatat ${stats.rejectedCount} lamaran yang gugur. Setiap evaluasi tahap berhenti membantumu memfokuskan latihan pada hal yang paling berdampak.`;
    } else if (stats.rejectedCount > 0) {
      context = 'rejection';
      note = `Meski ada ${stats.rejectedCount} proses yang terhenti, ${stats.inProcess} lamaran lainnya masih berjalan. Terus evaluasi dan jaga ritme belajarmu.`;
    } else if (stats.total > 0) {
      context = 'progress';
      note = `${stats.total} lowongan sudah terdokumentasi rapi (${stats.inProcess} sedang diproses). Konsistensi kecil hari ini membangun peluang besar.`;
    }

    const pool = EDITORIAL_QUOTES.filter((q) => q.context === context);
    const fallbackPool = EDITORIAL_QUOTES;
    const chosenPool = pool.length > 0 ? pool : fallbackPool;
    const index = (new Date().getDate() + quoteOffset) % chosenPool.length;

    return {
      activeQuote: chosenPool[index],
      progressNote: note,
    };
  }, [stats, quoteOffset, userName]);

  return (
    <section aria-label="Ringkasan progres lamaran" className="space-y-4">
      {/* 4-column hairline summary grid */}
      <div className="grid grid-cols-2 divide-y divide-[#E5E7EB] overflow-hidden rounded-lg border border-[#E5E7EB] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Total Lamaran</p>
          <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1F2937]">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {stats.submittedCount} sudah dikirim
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Sedang Diproses</p>
          <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1E3A8A]">
            {stats.inProcess}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Applied hingga Offering
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Tingkat Panggilan Interview</p>
          <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#065F46]">
            {stats.interviewRate}%
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Dari total lamaran terkirim
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#6B7280]">Tahap Paling Sering Gugur</p>
          <p
            className="mt-1.5 truncate text-base font-semibold text-[#1F2937] sm:text-lg"
            title={stats.topStopStage}
          >
            {stats.topStopStage}
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            {stats.topStopCount > 0 ? `${stats.topStopCount} kali tercatat` : 'Catat evaluasi saat ditolak'}
          </p>
        </div>
      </div>

      {/* Editorial Daily Quote & Progress */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#E5E7EB] bg-white px-5 py-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <p className="font-serif text-base italic leading-relaxed text-[#1F2937]">
            “{activeQuote.text}”
          </p>
          <p className="text-xs text-[#4B5563]">
            {progressNote}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQuoteOffset((prev) => prev + 1)}
          className="inline-flex items-center gap-1.5 self-start rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-[#4B5563] whitespace-nowrap shrink-0 hover:bg-[#F3F4F6] hover:text-[#1F2937] transition-colors sm:self-center"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Kutipan lain</span>
        </button>
      </div>
    </section>
  );
}
