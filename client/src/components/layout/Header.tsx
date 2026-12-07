import React, { useState, useEffect, useMemo } from 'react';
import { SlidersHorizontal, Sun, Moon } from 'lucide-react';
import { Alarm } from '../../types/alarm';
import { getTimeUntilAlarm } from '../../utils/timeFormat';
import { Haptics } from '../../services/HapticFeedback';
import { TabType } from './BottomNav';

interface HeaderProps {
  alarms?: Alarm[];
  hasAlarms?: boolean;
  subtitle?: string;
  activeTab?: TabType;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onOpenSettings: () => void;
  onNewAlarm?: () => void;
  onInstantTest?: () => void;
}

function formatCompactCountdown(alarms: Alarm[]): string | null {
  const enabled = alarms.filter((a) => a.isEnabled);
  if (enabled.length === 0) return null;

  let minTotalMinutes = Infinity;
  for (const alarm of enabled) {
    const { totalMinutes } = getTimeUntilAlarm(alarm.time, alarm.daysOfWeek);
    if (totalMinutes < minTotalMinutes) {
      minTotalMinutes = totalMinutes;
    }
  }
  if (!Number.isFinite(minTotalMinutes)) return null;

  const days = Math.floor(minTotalMinutes / (60 * 24));
  const hours = Math.floor((minTotalMinutes % (60 * 24)) / 60);
  const mins = minTotalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `Ring in ${days}d ${hours}h` : `Ring in ${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `Ring in ${hours}h ${mins}m` : `Ring in ${hours}h`;
  }
  return `Ring in ${mins}m`;
}

export const Header: React.FC<HeaderProps> = ({
  alarms = [],
  hasAlarms,
  subtitle,
  activeTab,
  theme = 'dark',
  onToggleTheme,
  onOpenSettings,
}) => {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    if (activeTab === 'PROFILE') return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [activeTab]);

  const rawHours = now.getHours();
  const ampm = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const hoursStr = String(hours12).padStart(2, '0');
  const minutesStr = String(now.getMinutes()).padStart(2, '0');
  const dateStr = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const compactCountdown = useMemo(
    () => (alarms.length > 0 ? formatCompactCountdown(alarms) : null),
    // Re-evaluate as minute changes or alarms array updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alarms, minutesStr, hoursStr]
  );

  const anyAlarmsExist = hasAlarms ?? alarms.length > 0;
  const displayCountdown = compactCountdown || subtitle;
  const isAlarmCountingDown = Boolean(
    displayCountdown &&
      displayCountdown !== 'All alarms off' &&
      displayCountdown !== 'No alarms active'
  );
  const pillText = !anyAlarmsExist
    ? 'No alarms set'
    : isAlarmCountingDown
      ? displayCountdown
      : 'No alarms active';

  return (
    <>
      {/* Top App Shell Header */}
      <header className="px-page-margin pt-[max(20px,env(safe-area-inset-top))] pb-gutter-md flex items-center justify-between">
        <span className="font-headline text-title-lg text-m3-text tracking-tight">
          Rise
        </span>

        <div className="flex items-center gap-gutter-sm">
          {onToggleTheme && (
            <button
              type="button"
              onClick={() => {
                Haptics.selection();
                onToggleTheme();
              }}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-m3-header-btn text-m3-text transition-colors duration-state-change ease-state-change hover:bg-m3-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn"
            >
              {theme === 'dark' ? (
                <Sun className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open preferences"
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-m3-header-btn text-m3-text transition-colors duration-state-change ease-state-change hover:bg-m3-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn"
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Editorial Hero Clock & Next-Alarm Countdown */}
      {activeTab !== 'PROFILE' && (
        <section
          aria-label="Current time and next alarm"
          className="px-page-margin pt-gutter-lg pb-gutter-xl flex flex-col items-start gap-gutter-md"
        >
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-label text-label-md text-m3-subtext">{dateStr}</p>
            <div className="flex items-baseline gap-gutter-sm">
              <h1 className="font-display text-display-lg-mobile text-m3-text tabular-nums">
                {hoursStr}:{minutesStr}
              </h1>
              <span className="font-label text-label-lg text-m3-subtext">{ampm}</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-gutter-sm rounded-full bg-m3-pill px-gutter-lg py-gutter-sm">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isAlarmCountingDown ? 'bg-m3-secondary' : 'bg-m3-outline'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono text-mono-md text-m3-text tabular-nums">
              {pillText}
            </span>
          </div>
        </section>
      )}
    </>
  );
};
