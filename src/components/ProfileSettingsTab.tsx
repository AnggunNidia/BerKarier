import { useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { JobApplication, UserProfile } from '../types/career';
import { testGeminiConnection } from '../utils/gemini';
import { parseUserSkills } from '../utils/matcher';
import {
  exportApplicationsCsv,
  exportBackupJson,
  parseBackupJson,
} from '../utils/storage';

interface ProfileSettingsTabProps {
  profile: UserProfile;
  applications: JobApplication[];
  geminiApiKey: string;
  onSaveProfile: (profile: UserProfile, recalculateExisting: boolean) => void;
  onSaveGeminiKey: (key: string) => void;
  onImportData: (data: { profile?: UserProfile; applications: JobApplication[] }) => void;
  onResetSamples: () => void;
  onClearAll: () => void;
}

export function ProfileSettingsTab({
  profile,
  applications,
  geminiApiKey,
  onSaveProfile,
  onSaveGeminiKey,
  onImportData,
  onResetSamples,
  onClearAll,
}: ProfileSettingsTabProps) {
  const [formProfile, setFormProfile] = useState<UserProfile>(profile);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);

  const [keyInput, setKeyInput] = useState(geminiApiKey);
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [dataMessage, setDataMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedSkills = parseUserSkills(formProfile.skillsText);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(formProfile, true);
    setProfileSavedMsg('Profil tersimpan dan skor kecocokan lowongan telah diperbarui.');
    setTimeout(() => setProfileSavedMsg(null), 3500);
  };

  const handleSaveAndTestKey = async () => {
    const clean = keyInput.trim();
    onSaveGeminiKey(clean);
    if (!clean) {
      setKeyStatus({ ok: true, message: 'API Key dihapus. Aplikasi menggunakan mode Kata Kunci Otomatis.' });
      return;
    }

    setTestingKey(true);
    setKeyStatus(null);
    const res = await testGeminiConnection(clean);
    setKeyStatus(res);
    setTestingKey(false);
  };

  const handleClearKey = () => {
    setKeyInput('');
    onSaveGeminiKey('');
    setKeyStatus({ ok: true, message: 'API Key dihapus dari browser ini.' });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseBackupJson(text);
      onImportData(imported);
      if (imported.profile) {
        setFormProfile(imported.profile);
      }
      setDataMessage({
        ok: true,
        text: `Berhasil mengimpor ${imported.applications.length} data lamaran.`,
      });
    } catch (err) {
      setDataMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal membaca file JSON.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="border-b border-[#E5E7EB] pb-4">
        <h1 className="font-serif text-xl font-semibold text-[#1F2937] sm:text-2xl">
          Profil & Pengaturan
        </h1>
        <p className="mt-0.5 text-sm text-[#4B5563]">
          Lengkapi profil keahlian untuk kalkulator kecocokan, atur Gemini API opsional, dan kelola cadangan data lokalmu.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8 items-start">
        {/* Left: User Profile Form */}
        <form
          onSubmit={handleProfileSubmit}
          className="lg:col-span-7 rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-5"
        >
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
              Profil & Keahlian Kandidat
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Data ini digunakan sebagai acuan perhitungan Persentase Kecocokan pada setiap lowongan.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[#4B5563]">
                Nama Lengkap
              </label>
              <input
                id="prof-name"
                type="text"
                value={formProfile.name}
                onChange={(e) => setFormProfile({ ...formProfile, name: e.target.value })}
                placeholder="Nama Anda"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-role" className="block text-xs font-medium text-[#4B5563]">
                Target Posisi
              </label>
              <input
                id="prof-role"
                type="text"
                value={formProfile.targetRole}
                onChange={(e) => setFormProfile({ ...formProfile, targetRole: e.target.value })}
                placeholder="Contoh: Frontend Developer / Data Analyst"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-edu" className="block text-xs font-medium text-[#4B5563]">
                Pendidikan / Latar Belakang
              </label>
              <input
                id="prof-edu"
                type="text"
                value={formProfile.education}
                onChange={(e) => setFormProfile({ ...formProfile, education: e.target.value })}
                placeholder="Contoh: S1 Teknik Informatika"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-loc" className="block text-xs font-medium text-[#4B5563]">
                Lokasi yang Diinginkan
              </label>
              <input
                id="prof-loc"
                type="text"
                value={formProfile.preferredLocation}
                onChange={(e) =>
                  setFormProfile({ ...formProfile, preferredLocation: e.target.value })
                }
                placeholder="Contoh: Jakarta / Remote"
                className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-skills" className="block text-xs font-medium text-[#4B5563]">
              Daftar Keahlian / Skills (pisahkan dengan koma)
            </label>
            <input
              id="prof-skills"
              type="text"
              value={formProfile.skillsText}
              onChange={(e) => setFormProfile({ ...formProfile, skillsText: e.target.value })}
              placeholder="SQL, Python, Excel, Tableau, Git, Komunikasi"
              className="mt-1 min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-sm"
            />
            {parsedSkills.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {parsedSkills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 text-xs text-[#4B5563]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="prof-exp" className="block text-xs font-medium text-[#4B5563]">
              Ringkasan Pengalaman
            </label>
            <textarea
              id="prof-exp"
              rows={4}
              value={formProfile.experienceSummary}
              onChange={(e) =>
                setFormProfile({ ...formProfile, experienceSummary: e.target.value })
              }
              placeholder="Ceritakan secara singkat pengalaman kerja, proyek relevan, atau pencapaian utama Anda..."
              className="mt-1 w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-base leading-relaxed text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:text-sm"
            />
          </div>

          <div className="flex flex-col-reverse justify-between gap-3 border-t border-[#E5E7EB] pt-4 sm:flex-row sm:items-center">
            <div className="text-xs text-[#065F46]">
              {profileSavedMsg && (
                <span className="inline-flex items-center gap-1 font-medium">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{profileSavedMsg}</span>
                </span>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#172E6E] transition-colors sm:w-auto"
            >
              Simpan Profil & Hitung Ulang Skor
            </button>
          </div>
        </form>

        {/* Right: Gemini Free Tier API + Data Backup */}
        <div className="lg:col-span-5 space-y-6">
          {/* Gemini API Key Card */}
          <section
            aria-label="Pengaturan Google Gemini API"
            className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                Google Gemini API (Gratis · Opsional)
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#4B5563]">
                Tanpa API Key, aplikasi tetap berjalan penuh dengan pencocokan kata kunci otomatis. Pasang API Key Gemini gratis jika ingin rangkuman AI dan saran CV yang lebih kontekstual.
              </p>
            </div>

            <div>
              <label htmlFor="gemini-key" className="block text-xs font-medium text-[#4B5563]">
                Gemini API Key (Disimpan di localStorage browser Anda)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="gemini-key"
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  className="min-h-[44px] w-full rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 font-mono text-base text-[#1F2937] focus:border-[#1E3A8A] focus:bg-white focus:outline-none md:min-h-[38px] md:text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6] md:min-h-[38px] md:min-w-[38px]"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testingKey}
                onClick={handleSaveAndTestKey}
                className="min-h-[44px] flex-1 rounded-md bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#172E6E] disabled:opacity-60 sm:flex-initial md:min-h-[38px]"
              >
                {testingKey ? 'Menguji Koneksi...' : 'Simpan & Uji Koneksi'}
              </button>
              {keyInput && (
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="min-h-[44px] rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#4B5563] hover:bg-[#F3F4F6] md:min-h-[38px]"
                >
                  Hapus Key
                </button>
              )}
            </div>

            {keyStatus && (
              <div
                className={`rounded-md border px-3 py-2 text-xs ${
                  keyStatus.ok
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                    : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                {keyStatus.message}
              </div>
            )}

            <div className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 space-y-2">
              <p className="text-xs font-semibold text-[#1F2937]">
                Cara Mendapatkan API Key Gemini Gratis:
              </p>
              <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[#4B5563]">
                <li>
                  Buka{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-[#1E3A8A] underline underline-offset-2"
                  >
                    Google AI Studio API Keys
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>{' '}
                  dan masuk dengan akun Google Anda.
                </li>
                <li>Klik tombol <strong>Create API Key</strong> (pilih Free Tier / tanpa billing).</li>
                <li>Salin key yang muncul, lalu tempel pada kolom di atas dan klik <strong>Simpan & Uji Koneksi</strong>.</li>
              </ol>
              <p className="text-[11px] text-[#6B7280]">
                Catatan keamanan: Key hanya tersimpan di browser perangkat Anda sendiri dan dikirim langsung ke Google Gemini API saat Anda menekan analisis. Jangan gunakan di komputer publik.
              </p>
            </div>
          </section>

          {/* Export / Import Data */}
          <section
            aria-label="Backup dan ekspor data"
            className="rounded-lg border border-[#E5E7EB] bg-white p-4 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#1F2937]">
                Cadangan Data & Ekspor
              </h2>
              <p className="mt-0.5 text-xs text-[#4B5563]">
                Seluruh data tersimpan di <code className="font-mono">localStorage</code> browser ({applications.length} lamaran). Ekspor secara berkala agar data aman lintas perangkat.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => exportBackupJson(profile, applications)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6] md:min-h-[38px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export Backup JSON</span>
              </button>

              <button
                type="button"
                onClick={() => exportApplicationsCsv(applications)}
                disabled={applications.length === 0}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs font-medium text-[#1F2937] hover:bg-[#F3F4F6] disabled:opacity-50 md:min-h-[38px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export Tabel CSV</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-[#1E3A8A] bg-white px-3 py-2 text-xs font-medium text-[#1E3A8A] hover:bg-[#1E3A8A]/5 sm:col-span-2 md:min-h-[38px]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Backup JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileImport}
                className="hidden"
              />
            </div>

            {dataMessage && (
              <div
                className={`rounded-md border px-3 py-2 text-xs ${
                  dataMessage.ok
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                    : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                {dataMessage.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3">
              <button
                type="button"
                onClick={() => {
                  onResetSamples();
                  setDataMessage({ ok: true, text: 'Contoh data awal berhasil dimuat kembali.' });
                }}
                className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-[#4B5563] hover:text-[#1F2937]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Muat Contoh Data</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex min-h-[40px] items-center gap-1 text-xs font-medium text-[#991B1B] hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hapus Semua Lamaran</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#991B1B]">Hapus semua?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                      setDataMessage({ ok: true, text: 'Seluruh daftar lamaran telah dikosongkan.' });
                    }}
                    className="min-h-[36px] rounded bg-[#991B1B] px-3 py-1 text-xs font-medium text-white"
                  >
                    Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[36px] rounded border border-[#E5E7EB] px-3 py-1 text-xs text-[#4B5563]"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
