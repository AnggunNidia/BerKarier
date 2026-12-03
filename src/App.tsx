import { useEffect, useState } from 'react';
import { FindJobsTab } from './components/FindJobsTab';
import { ProfileSettingsTab } from './components/ProfileSettingsTab';
import { TopBar } from './components/TopBar';
import { TrackerTab } from './components/TrackerTab';
import { SAMPLE_APPLICATIONS } from './data/defaults';
import { AppTab, JobApplication, UserProfile } from './types/career';
import { calculateKeywordMatch } from './utils/matcher';
import {
  loadApplications,
  loadGeminiKey,
  loadProfile,
  saveApplications,
  saveGeminiKey,
  saveProfile,
} from './utils/storage';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('tracker');
  const [findSubTabKey, setFindSubTabKey] = useState<{
    tab: 'search' | 'rss' | 'clipper';
    nonce: number;
  }>({ tab: 'search', nonce: 0 });

  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [applications, setApplications] = useState<JobApplication[]>(() => loadApplications());
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => loadGeminiKey());

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveApplications(applications);
  }, [applications]);

  const handleQuickAdd = () => {
    setFindSubTabKey((prev) => ({ tab: 'clipper', nonce: prev.nonce + 1 }));
    setActiveTab('find');
  };

  const handleAddApplication = (newJob: JobApplication) => {
    setApplications((prev) => [newJob, ...prev]);
  };

  const handleUpdateApplication = (updated: JobApplication) => {
    setApplications((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleDeleteApplication = (id: string) => {
    setApplications((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveProfile = (nextProfile: UserProfile, recalculateExisting: boolean) => {
    setProfile(nextProfile);
    if (recalculateExisting) {
      setApplications((prev) =>
        prev.map((job) => ({
          ...job,
          match: calculateKeywordMatch(
            nextProfile,
            job.requiredSkills,
            job.rawDescription || job.summary,
            job.position
          ),
        }))
      );
    }
  };

  const handleSaveGeminiKey = (nextKey: string) => {
    saveGeminiKey(nextKey);
    setGeminiApiKey(nextKey.trim());
  };

  const handleImportData = (data: { profile?: UserProfile; applications: JobApplication[] }) => {
    if (data.profile) {
      setProfile(data.profile);
    }
    setApplications(data.applications);
  };

  const handleResetSamples = () => {
    const recalculated = SAMPLE_APPLICATIONS.map((job) => ({
      ...job,
      match: calculateKeywordMatch(
        profile,
        job.requiredSkills,
        job.rawDescription || job.summary,
        job.position
      ),
    }));
    setApplications(recalculated);
  };

  const handleClearAll = () => {
    setApplications([]);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#1F2937]">
      <TopBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onQuickAdd={handleQuickAdd}
      />

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 pt-5 pb-8 sm:px-6 sm:py-8">
        {activeTab === 'tracker' && (
          <TrackerTab
            applications={applications}
            profile={profile}
            geminiApiKey={geminiApiKey}
            onUpdateApplication={handleUpdateApplication}
            onDeleteApplication={handleDeleteApplication}
            onGoToAddJob={handleQuickAdd}
            onLoadSampleData={handleResetSamples}
          />
        )}

        {activeTab === 'find' && (
          <FindJobsTab
            key={findSubTabKey.nonce}
            profile={profile}
            geminiApiKey={geminiApiKey}
            savedApplications={applications}
            initialSubTab={findSubTabKey.tab}
            onAddApplication={handleAddApplication}
            onGoToTracker={() => setActiveTab('tracker')}
            onGoToProfile={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileSettingsTab
            profile={profile}
            applications={applications}
            geminiApiKey={geminiApiKey}
            onSaveProfile={handleSaveProfile}
            onSaveGeminiKey={handleSaveGeminiKey}
            onImportData={handleImportData}
            onResetSamples={handleResetSamples}
            onClearAll={handleClearAll}
          />
        )}
      </main>

      <footer className="border-t border-[#E5E7EB] bg-white pt-4 pb-24 md:py-4">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-2 px-4 text-xs text-[#6B7280] sm:px-6">
          <span>BerKarier — Data tersimpan secara lokal di browser perangkat Anda.</span>
        </div>
      </footer>
    </div>
  );
}
