import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  ScanLine,
  Dumbbell,
  Sun,
  Smartphone,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { Alarm, DismissalType } from '../../types/alarm';
import { Haptics } from '../../services/HapticFeedback';

interface AlarmCardProps {
  alarm: Alarm;
  onToggle: (id: string) => void;
  onEdit: (alarm: Alarm) => void;
  onDelete: (id: string) => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDaysLabel(daysOfWeek: number[]): string {
  if (!daysOfWeek || daysOfWeek.length === 0) return 'Once';
  if (daysOfWeek.length === 7) return 'Every day';
  const sorted = [...daysOfWeek].sort((a, b) => a - b);
  if (sorted.length === 5 && sorted.join(',') === '1,2,3,4,5') return 'Weekdays';
  if (sorted.length === 2 && sorted.join(',') === '0,6') return 'Weekends';
  return sorted.map((d) => DAY_NAMES[d] ?? '').filter(Boolean).join(', ');
}

function getTaskMeta(dismissalType: DismissalType, alarm: Alarm) {
  switch (dismissalType) {
    case 'MATH':
      return { icon: Calculator, label: 'Math puzzle' };
    case 'OBJECT_MATCH':
      return {
        icon: ScanLine,
        label: alarm.targetLocation ? `Scan ${alarm.targetLocation}` : 'Scan object',
      };
    case 'PUSHUP_MATH':
      return { icon: Dumbbell, label: `${alarm.pushupTarget || 10} Push-ups` };
    case 'BRIGHTNESS':
      return { icon: Sun, label: 'Light sensor' };
    case 'CLICK_SHAKE':
      return { icon: Smartphone, label: 'Tap & shake' };
    case 'FACE_AWAY':
      return { icon: Smartphone, label: 'Put phone away' };
    case 'RANDOM':
    default:
      return { icon: Shuffle, label: 'Random challenge' };
  }
}

export const AlarmCard: React.FC<AlarmCardProps> = React.memo(({
  alarm,
  onToggle,
  onEdit,
  onDelete,
}) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);

  const [hStr, mStr] = alarm.time.split(':');
  const h24 = parseInt(hStr, 10) || 0;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const displayTime = `${String(h12).padStart(2, '0')}:${mStr || '00'}`;

  const daysLabel = formatDaysLabel(alarm.daysOfWeek);
  const subtitle = alarm.label ? `${alarm.label} · ${daysLabel}` : daysLabel;

  const { icon: TaskIcon, label: taskLabel } = getTaskMeta(alarm.dismissalType, alarm);

  const startLongPress = () => {
    didLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      Haptics.medium();
      setShowDeleteConfirm(true);
    }, 550);
  };

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleCardClick = () => {
    if (didLongPress.current) {
      didLongPress.current = false;
      return;
    }
    Haptics.light();
    onEdit(alarm);
  };

  return (
    <>
      <article
        onClick={handleCardClick}
        onTouchStart={startLongPress}
        onTouchEnd={clearLongPress}
        onTouchMove={clearLongPress}
        onMouseDown={startLongPress}
        onMouseUp={clearLongPress}
        onMouseLeave={clearLongPress}
        onContextMenu={(e) => {
          e.preventDefault();
          Haptics.medium();
          setShowDeleteConfirm(true);
        }}
        className={`rounded-lg p-gutter-xl flex items-center justify-between gap-gutter-lg transition-colors duration-state-change ease-state-change cursor-pointer ${
          alarm.isEnabled
            ? 'bg-m3-card hover:bg-m3-surface'
            : 'bg-m3-card-muted hover:bg-m3-card'
        }`}
      >
        <div className="flex flex-col gap-gutter-sm min-w-0">
          <div className="flex items-baseline gap-gutter-xs">
            <h3 className="font-display text-headline-lg-mobile text-m3-text tabular-nums">
              {displayTime}
            </h3>
            <span className="font-label text-label-md text-m3-subtext">{ampm}</span>
          </div>

          <p className="font-body text-body-md text-m3-subtext truncate">{subtitle}</p>

          <div className="pt-gutter-xs">
            <span
              className={`inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high px-gutter-md py-gutter-xs font-label text-label-md ${
                alarm.isEnabled ? 'text-m3-primary-text' : 'text-m3-subtext'
              }`}
            >
              <TaskIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} aria-hidden="true" />
              <span>{taskLabel}</span>
            </span>
          </div>
        </div>

        <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            role="switch"
            aria-checked={alarm.isEnabled}
            aria-label={`Enable ${displayTime} ${ampm} alarm`}
            onClick={(e) => {
              e.stopPropagation();
              Haptics.medium();
              onToggle(alarm.id);
            }}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn ${
              alarm.isEnabled ? 'bg-m3-primary-btn' : 'bg-m3-toggle-off'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 rounded-full transition-transform duration-state-change ease-state-change ${
                alarm.isEnabled
                  ? 'translate-x-6 bg-m3-toggle-thumb-on'
                  : 'translate-x-0 bg-m3-toggle-thumb-off'
              }`}
            />
          </button>
        </div>
      </article>

      {showDeleteConfirm &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-page-margin bg-black/60 backdrop-blur-sm animate-fade-in"
            onClick={() => setShowDeleteConfirm(false)}
          >
            <div
              className="w-full max-w-xs rounded-xl bg-m3-card p-page-margin border border-m3-outline-variant/40 shadow-card flex flex-col gap-gutter-lg animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-gutter-md">
                <div className="w-10 h-10 rounded-full bg-m3-error-container text-m3-on-error-container flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="font-title text-title-md text-m3-text">Delete alarm?</h4>
                  <p className="font-body text-body-md text-m3-subtext">
                    {displayTime} {ampm} {alarm.label ? `· ${alarm.label}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-m3-surface-highest"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    Haptics.heavy();
                    setShowDeleteConfirm(false);
                    onDelete(alarm.id);
                  }}
                  className="rounded-full bg-m3-error text-white dark:text-black px-gutter-lg py-gutter-sm font-label text-label-md"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
});

AlarmCard.displayName = 'AlarmCard';
