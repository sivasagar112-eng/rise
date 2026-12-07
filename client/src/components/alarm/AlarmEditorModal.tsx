import React, { useState, useRef } from 'react';
import { Alarm, DismissalType } from '../../types/alarm';
import { X, Trash2, Dumbbell, Smartphone, Calculator, Sun, ScanLine, Shuffle } from 'lucide-react';
import { ScrollPicker } from './ScrollPicker';
import { Haptics } from '../../services/HapticFeedback';
import { pickRandomAutoTask, recordLastAssignedTask } from '../../utils/taskRandomizer';

interface AlarmEditorModalProps {
  alarm?: Alarm | null;
  onSave: (alarm: Alarm) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

const TASK_META: Record<
  DismissalType,
  { label: string; desc: string; icon: React.ReactNode }
> = {
  PUSHUP_MATH: {
    label: '10 Push-ups',
    desc: '10 reps tracked with AI camera form detection.',
    icon: <Dumbbell className="w-5 h-5" strokeWidth={2.2} />,
  },
  CLICK_SHAKE: {
    label: 'Taps & shake',
    desc: '100 rapid screen taps + physical phone shake.',
    icon: <Smartphone className="w-5 h-5" strokeWidth={2.2} />,
  },
  MATH: {
    label: 'Math puzzle',
    desc: '3 mental arithmetic questions to wake up.',
    icon: <Calculator className="w-5 h-5" strokeWidth={2.2} />,
  },
  BRIGHTNESS: {
    label: 'Turn on lights',
    desc: 'Expose camera to room light to prove you are awake.',
    icon: <Sun className="w-5 h-5" strokeWidth={2.2} />,
  },
  OBJECT_MATCH: {
    label: 'Scan book',
    desc: 'AI object scan (mug, sink, book, plant, chair).',
    icon: <ScanLine className="w-5 h-5" strokeWidth={2.2} />,
  },
  RANDOM: {
    label: 'Random challenge',
    desc: 'Surprise challenge among all 5 tasks at ringing.',
    icon: <Shuffle className="w-5 h-5" strokeWidth={2.2} />,
  },
  FACE_AWAY: {
    label: 'Taps & shake',
    desc: '100 rapid screen taps + physical phone shake.',
    icon: <Smartphone className="w-5 h-5" strokeWidth={2.2} />,
  },
};

const DAYS = [
  { label: 'S', name: 'Sun', val: 0 },
  { label: 'M', name: 'Mon', val: 1 },
  { label: 'T', name: 'Tue', val: 2 },
  { label: 'W', name: 'Wed', val: 3 },
  { label: 'T', name: 'Thu', val: 4 },
  { label: 'F', name: 'Fri', val: 5 },
  { label: 'S', name: 'Sat', val: 6 },
];

export const AlarmEditorModal: React.FC<AlarmEditorModalProps> = ({
  alarm,
  onSave,
  onDelete,
  onClose,
}) => {
  const initialTime = alarm ? alarm.time : '07:00';
  const [initH, initM] = initialTime.split(':').map(Number);
  const [hour12, setHour12] = useState<number>(initH % 12 === 0 ? 12 : initH % 12);
  const [minute, setMinute] = useState<string>(String(initM).padStart(2, '0'));
  const [period, setPeriod] = useState<'AM' | 'PM'>(initH >= 12 ? 'PM' : 'AM');

  const [label, setLabel] = useState<string>(alarm ? alarm.label : '');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    alarm ? alarm.daysOfWeek : [0, 1, 2, 3, 4, 5, 6]
  );
  const [assignedTask, setAssignedTask] = useState<DismissalType>(() =>
    pickRandomAutoTask(alarm?.dismissalType, false)
  );
  const pushupTarget = 10;
  const [rampDuration, setRampDuration] = useState<number>(alarm ? alarm.rampDuration : 30);
  const [preAlarmMinutes, setPreAlarmMinutes] = useState<number>(
    alarm?.preAlarmMinutes !== undefined
      ? alarm.preAlarmMinutes
      : alarm?.preAlarmEnabled
      ? 5
      : 0
  );

  const [referenceDescriptor] = useState<string | null>(alarm?.referenceDescriptor || null);

  const toggleDay = (day: number) => {
    Haptics.selection();
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const setDaysPreset = (preset: 'all' | 'weekdays') => {
    Haptics.selection();
    if (preset === 'all') setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
    else setDaysOfWeek([1, 2, 3, 4, 5]);
  };

  const handleClose = () => {
    Haptics.light();
    onClose();
  };

  const handleSaveFinal = () => {
    Haptics.success();
    recordLastAssignedTask(assignedTask);
    const h24 = period === 'PM' ? (hour12 % 12) + 12 : hour12 % 12;
    const parsedMinute = Math.max(0, Math.min(59, parseInt(minute, 10) || 0));
    const finalTime = `${String(h24).padStart(2, '0')}:${String(parsedMinute).padStart(2, '0')}`;

    const updated: Alarm = {
      id: alarm ? alarm.id : `alarm-${Date.now()}`,
      time: finalTime,
      label: label.trim() || 'Alarm',
      daysOfWeek,
      dismissalType: assignedTask,
      pushupTarget,
      referenceDescriptor,
      rampDuration,
      preAlarmEnabled: preAlarmMinutes > 0,
      preAlarmMinutes,
      isEnabled: alarm ? alarm.isEnabled : true,
    };
    onSave(updated);
  };

  const touchStartYRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current !== null) {
      const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;
      if (deltaY > 80) {
        handleClose();
      }
      touchStartYRef.current = null;
    }
  };

  const taskInfo = TASK_META[assignedTask] || TASK_META.MATH;

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-m3-bg overflow-y-auto select-none animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="min-h-screen w-full max-w-md mx-auto bg-m3-bg px-page-margin pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] flex flex-col justify-between gap-gutter-xl sheet-up"
      >
        {/* Header */}
        <header
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="flex items-center justify-between gap-gutter-md pt-2"
        >
          <h1 className="font-headline text-headline-lg-mobile text-m3-text">
            {alarm ? 'Edit alarm' : 'Set alarm'}
          </h1>

          <div className="flex items-center gap-gutter-sm">
            {alarm && onDelete && (
              <button
                type="button"
                onClick={() => {
                  Haptics.heavy();
                  onDelete(alarm.id);
                }}
                aria-label="Delete alarm"
                className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-m3-error-container text-m3-on-error-container transition-colors duration-state-change ease-state-change active:scale-95"
              >
                <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close set alarm"
              className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-m3-header-btn text-m3-text transition-colors duration-state-change ease-state-change hover:bg-m3-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn"
            >
              <X className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Form */}
        <main className="flex flex-col gap-gutter-xl">
          {/* Time Wheel Card */}
          <section
            aria-label="Alarm time"
            className="rounded-xl bg-m3-card p-gutter-xl flex items-center justify-between gap-gutter-lg"
          >
            <div className="flex-1 grid grid-cols-[1fr_auto_1fr] items-center text-center gap-gutter-sm">
              {/* Hour */}
              <div className="flex flex-col items-center gap-gutter-xs">
                <ScrollPicker
                  items={HOURS_12}
                  selectedIndex={hour12 - 1}
                  onChange={(index) => setHour12(index + 1)}
                  itemHeight={52}
                />
                <span className="font-label text-label-md text-m3-subtext">Hour</span>
              </div>

              <span className="font-display text-display-lg-mobile text-m3-subtext pb-6">:</span>

              {/* Minute */}
              <div className="flex flex-col items-center gap-gutter-xs">
                <ScrollPicker
                  items={MINUTES_60}
                  selectedIndex={parseInt(minute, 10) || 0}
                  onChange={(index) => setMinute(String(index).padStart(2, '0'))}
                  itemHeight={52}
                />
                <span className="font-label text-label-md text-m3-subtext">Min</span>
              </div>
            </div>

            {/* AM / PM Segmented Pill */}
            <div className="rounded-full bg-m3-surface-high p-gutter-xs flex flex-col gap-gutter-xs shrink-0">
              {(['AM', 'PM'] as const).map((p) => {
                const isSelected = period === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      Haptics.selection();
                      setPeriod(p);
                    }}
                    className={`rounded-full px-gutter-lg py-gutter-sm font-label text-label-md transition-colors duration-state-change ease-state-change ${
                      isSelected
                        ? 'bg-m3-primary-btn text-m3-on-primary-btn'
                        : 'text-m3-subtext hover:text-m3-text'
                    }`}
                  >
                    <span>{p}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Repeat Days */}
          <section aria-label="Repeat days" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-m3-subtext">Repeat days</span>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => setDaysPreset('weekdays')}
                  className="rounded-full bg-m3-card text-m3-text px-gutter-md py-gutter-xs font-label text-label-md transition-colors duration-state-change ease-state-change hover:bg-m3-surface"
                >
                  <span>Weekdays</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDaysPreset('all')}
                  className="rounded-full bg-m3-card text-m3-text px-gutter-md py-gutter-xs font-label text-label-md transition-colors duration-state-change ease-state-change hover:bg-m3-surface"
                >
                  <span>Everyday</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-gutter-xs">
              {DAYS.map((d) => {
                const active = daysOfWeek.includes(d.val);
                return (
                  <button
                    key={d.val}
                    type="button"
                    aria-label={d.name}
                    aria-pressed={active}
                    onClick={() => toggleDay(d.val)}
                    className={`h-11 rounded-full font-label text-label-md transition-colors duration-state-change ease-state-change active:scale-95 ${
                      active
                        ? 'bg-m3-primary-btn text-m3-on-primary-btn'
                        : 'bg-m3-card text-m3-subtext hover:text-m3-text'
                    }`}
                  >
                    <span>{d.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Alarm Label */}
          <section aria-label="Alarm label" className="flex flex-col gap-gutter-sm">
            <label htmlFor="alarm-label" className="font-label text-label-md text-m3-subtext">
              Alarm label
            </label>
            <input
              id="alarm-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Morning Rise"
              className="w-full rounded-lg bg-m3-card border-0 px-gutter-xl py-gutter-lg font-body text-body-md text-m3-text placeholder:text-m3-subtext focus:outline-none focus:ring-2 focus:ring-m3-primary-btn"
            />
          </section>

          {/* Wake-up Challenge */}
          <section aria-label="Wake-up challenge" className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-m3-subtext">Wake-up challenge</span>
              <span className="font-label text-label-md text-m3-primary-text">Auto-assigned</span>
            </div>

            <div className="rounded-lg bg-m3-card p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <div className="w-11 h-11 rounded-lg bg-m3-surface-high text-m3-secondary flex items-center justify-center shrink-0">
                  {taskInfo.icon}
                </div>
                <div className="flex flex-col gap-gutter-xs min-w-0">
                  <div className="flex items-center gap-gutter-sm flex-wrap">
                    <span className="font-title text-title-md text-m3-text">
                      {taskInfo.label}
                    </span>
                    <span className="rounded-full bg-m3-surface-high px-gutter-sm py-gutter-xs font-label text-label-md text-m3-primary-text">
                      Active
                    </span>
                  </div>
                  <p className="font-body text-body-md text-m3-subtext text-pretty">
                    {taskInfo.desc}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Shuffle challenge"
                onClick={() => {
                  Haptics.selection();
                  setAssignedTask(pickRandomAutoTask(assignedTask, false));
                }}
                className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-m3-surface-high text-m3-text transition-colors duration-state-change ease-state-change hover:bg-m3-surface-highest active:scale-95"
              >
                <Shuffle className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Volume Ramp & Pre-Alarm */}
          <section aria-label="Audio options" className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="volume-ramp" className="font-label text-label-md text-m3-subtext">
                Volume ramp
              </label>
              <select
                id="volume-ramp"
                value={rampDuration}
                onChange={(e) => {
                  Haptics.selection();
                  setRampDuration(Number(e.target.value));
                }}
                className="w-full rounded-lg bg-m3-card border-0 px-gutter-lg py-gutter-md font-body text-body-md text-m3-text focus:outline-none focus:ring-2 focus:ring-m3-primary-btn"
              >
                <option value={30}>30 seconds</option>
                <option value={15}>15 seconds</option>
                <option value={0}>Instant</option>
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="pre-alarm" className="font-label text-label-md text-m3-subtext">
                Pre-alarm
              </label>
              <select
                id="pre-alarm"
                value={preAlarmMinutes}
                onChange={(e) => {
                  Haptics.selection();
                  setPreAlarmMinutes(Number(e.target.value));
                }}
                className="w-full rounded-lg bg-m3-card border-0 px-gutter-lg py-gutter-md font-body text-body-md text-m3-text focus:outline-none focus:ring-2 focus:ring-m3-primary-btn"
              >
                <option value={0}>Off</option>
                <option value={5}>5 min before</option>
                <option value={10}>10 min before</option>
                <option value={15}>15 min before</option>
              </select>
            </div>
          </section>
        </main>

        {/* Primary Submit */}
        <footer className="pt-gutter-sm">
          <button
            type="button"
            onClick={handleSaveFinal}
            className="w-full inline-flex items-center justify-center rounded-full bg-m3-primary-btn text-m3-on-primary-btn px-gutter-xl py-gutter-lg font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-m3-primary-btn-hover active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn"
          >
            <span>{alarm ? 'Save changes' : 'Confirm & set alarm'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
