import React from 'react';
import { AlarmClock, User } from 'lucide-react';

export type TabType = 'ALARM' | 'PROFILE';

interface BottomNavProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onNewAlarm?: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-30 px-page-margin pb-[max(16px,env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-xs rounded-full bg-m3-nav-bg p-gutter-xs grid grid-cols-2 items-center gap-gutter-xs border border-m3-outline-variant/40 dark:border-m3-outline-variant/30 shadow-card">
        <button
          type="button"
          onClick={() => onSelectTab('ALARM')}
          aria-current={activeTab === 'ALARM' ? 'page' : undefined}
          className={`flex items-center justify-center gap-gutter-sm rounded-full py-gutter-md px-gutter-lg font-label text-label-lg transition-colors duration-state-change ease-state-change active:scale-[0.98] ${
            activeTab === 'ALARM'
              ? 'bg-m3-primary-btn text-m3-on-primary-btn'
              : 'text-m3-subtext hover:text-m3-text'
          }`}
        >
          <AlarmClock className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
          <span>Alarms</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('PROFILE')}
          aria-current={activeTab === 'PROFILE' ? 'page' : undefined}
          className={`flex items-center justify-center gap-gutter-sm rounded-full py-gutter-md px-gutter-lg font-label text-label-lg transition-colors duration-state-change ease-state-change active:scale-[0.98] ${
            activeTab === 'PROFILE'
              ? 'bg-m3-primary-btn text-m3-on-primary-btn'
              : 'text-m3-subtext hover:text-m3-text'
          }`}
        >
          <User className="w-[18px] h-[18px]" strokeWidth={2.1} aria-hidden="true" />
          <span>Profile</span>
        </button>
      </div>
    </nav>
  );
};
