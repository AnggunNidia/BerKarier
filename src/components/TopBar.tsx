import { Briefcase, Compass, Plus, User } from 'lucide-react';
import { AppTab } from '../types/career';

interface TopBarProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  onQuickAdd: () => void;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  Icon: typeof Briefcase;
}> = [
  { id: 'tracker', label: 'Dashboard & Tracker', mobileLabel: 'Tracker', Icon: Briefcase },
  { id: 'find', label: 'Cari & Tambah Lowongan', mobileLabel: 'Cari Lowongan', Icon: Compass },
  { id: 'profile', label: 'Profil & Pengaturan', mobileLabel: 'Profil', Icon: User },
];

export function TopBar({ activeTab, onChangeTab, onQuickAdd }: TopBarProps) {
  return (
    <>
      {/* Top Header: Clean 1-row on mobile, 3-zone on desktop */}
      <header className="border-b border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onChangeTab('tracker')}
            className="min-h-[40px] font-serif text-xl font-semibold tracking-tight text-[#1F2937] whitespace-nowrap shrink-0 hover:text-[#1E3A8A] transition-colors"
          >
            BerKarier
          </button>

          {/* Zone 2: Desktop navigation links */}
          <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[#1E3A8A]'
                      : 'text-[#4B5563] hover:text-[#1F2937]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[#1E3A8A]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onQuickAdd}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-md bg-[#1E3A8A] px-3.5 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#172E6E] transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Tambah Lowongan</span>
              <span className="sm:hidden">Tambah</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-sm md:hidden pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 items-stretch">
          {NAV_ITEMS.map(({ id, mobileLabel, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-2 py-1.5 transition-colors ${
                  isActive
                    ? 'text-[#1E3A8A]'
                    : 'text-[#6B7280] active:bg-[#F3F4F6]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-6 h-[2px] bg-[#1E3A8A]"
                  />
                )}
                <Icon className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                  {mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
