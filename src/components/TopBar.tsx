import { Plus } from 'lucide-react';
import { AppTab } from '../types/career';

interface TopBarProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  onQuickAdd: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'tracker', label: 'Dashboard & Tracker' },
  { id: 'find', label: 'Cari & Tambah Lowongan' },
  { id: 'profile', label: 'Profil & Pengaturan' },
];

export function TopBar({ activeTab, onChangeTab, onQuickAdd }: TopBarProps) {
  return (
    <header className="border-b border-[#E5E7EB] bg-white">
      <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('tracker')}
          className="font-serif text-xl font-semibold tracking-tight text-[#1F2937] whitespace-nowrap shrink-0 hover:text-[#1E3A8A] transition-colors"
        >
          BerKarier
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Navigasi utama" className="order-3 flex w-full items-center gap-6 overflow-x-auto border-t border-[#F3F4F6] pt-2.5 md:order-2 md:w-auto md:border-t-0 md:pt-0">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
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
        <div className="order-2 flex items-center shrink-0 md:order-3">
          <button
            type="button"
            onClick={onQuickAdd}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A8A] px-3.5 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#172E6E] transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Lowongan</span>
          </button>
        </div>
      </div>
    </header>
  );
}
