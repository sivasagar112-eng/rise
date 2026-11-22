import React, { useState, useRef } from 'react';
import { Alarm, DismissalType } from '../../types/alarm';
import { X, Trash2, Dumbbell, Smartphone, Calculator, Sun, Scan, Shuffle } from 'lucide-react';
import { ScrollPicker } from './ScrollPicker';
import { Haptics } from '../../services/HapticFeedback';

interface AlarmEditorModalProps {
  alarm?: Alarm | null;
  onSave: (alarm: Alarm) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

const AUTO_TASKS: DismissalType[] = [
  'PUSHUP_MATH',
  'CLICK_SHAKE',
  'MATH',
  'BRIGHTNESS',
  'OBJECT_MATCH',
];

const TASK_META: Record<
  DismissalType,
  { label: string; desc: string; icon: React.ReactNode; bg: string; text: string; border: string }
> = {
  PUSHUP_MATH: {
    label: 'Push-ups',
    desc: '10 reps tracked with AI camera form detection',
    icon: <Dumbbell size={18} strokeWidth={2.4} />,
    bg: 'bg-purple-500/10',
    text: 'text-purple-400',
    border: 'border-purple-500/20',
  },
  CLICK_SHAKE: {
    label: 'Taps & Shake',
    desc: '100 rapid screen taps + physical phone shake',
    icon: <Smartphone size={18} strokeWidth={2.4} />,
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    border: 'border-amber-500/20',
  },
  MATH: {
    label: 'Math Puzzles',
    desc: '3 mental arithmetic questions to activate your brain',
    icon: <Calculator size={18} strokeWidth={2.4} />,
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    border: 'border-emerald-500/20',
  },
  BRIGHTNESS: {
    label: 'Turn on Lights',
    desc: 'Expose camera to room light to prove you are awake',
    icon: <Sun size={18} strokeWidth={2.4} />,
    bg: 'bg-yellow-500/10',
    text: 'text-yellow-400',
    border: 'border-yellow-500/20',
  },
  OBJECT_MATCH: {
    label: 'Scan Household Object',
    desc: 'AI object scan (mug, sink, book, plant, chair)',
    icon: <Scan size={18} strokeWidth={2.4} />,
    bg: 'bg-sky-500/10',
    text: 'text-sky-400',
    border: 'border-sky-500/20',
  },
  RANDOM: {
    label: 'Random Challenge',
    desc: 'Surprise challenge among all 5 tasks at ringing',
    icon: <Shuffle size={18} strokeWidth={2.4} />,
    bg: 'bg-blue-500/10',
    text: 'text-blue-400',
    border: 'border-blue-500/20',
  },
  FACE_AWAY: {
    label: 'Taps & Shake',
    desc: '100 rapid screen taps',
    icon: <Smartphone size={18} strokeWidth={2.4} />,
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    border: 'border-amber-500/20',
  },
};

const getRandomAutoTask = (current?: DismissalType): DismissalType => {
  const choices = current ? AUTO_TASKS.filter((t) => t !== current) : AUTO_TASKS;
  return choices[Math.floor(Math.random() * choices.length)];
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
  const [assignedTask, setAssignedTask] = useState<DismissalType>(() => {
    if (alarm?.dismissalType && AUTO_TASKS.includes(alarm.dismissalType)) {
      return alarm.dismissalType;
    }
    return getRandomAutoTask();
  });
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

  const setDaysPreset = (preset: 'all' | 'weekdays' | 'weekends' | 'none') => {
    Haptics.selection();
    if (preset === 'all') setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
    else if (preset === 'weekdays') setDaysOfWeek([1, 2, 3, 4, 5]);
    else if (preset === 'weekends') setDaysOfWeek([0, 6]);
    else setDaysOfWeek([]);
  };

  const handleClose = () => {
    Haptics.light();
    onClose();
  };

  const handleSaveFinal = () => {
    Haptics.success();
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

  return (
    <div
      onClick={handleClose}
      className="fixed inset-0 z-50 animate-fade-in"
      style={{
        backgroundColor: 'var(--surface-overlay)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full select-none overflow-y-auto bg-theme-bg text-theme-text flex flex-col sheet-up scroll-container"
      >
        {/* ── Gesture Drag Handle ── */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="pt-3 pb-1 flex justify-center cursor-pointer shrink-0"
        >
          <div className="w-12 h-1.5 rounded-full bg-theme-border opacity-70 transition-opacity hover:opacity-100" />
        </div>

        {/* ════════════════════════════════════════════
             PAGE 1: SET ALARM TIME & SCHEDULE
             ════════════════════════════════════════════ */}
          <div className="flex flex-col flex-1">
            {/* Header */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="sticky top-0 z-10 backdrop-blur-xl border-b border-theme-border px-6 pt-3 pb-4 bg-theme-bg/95"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext">
                      {alarm ? 'Edit Alarm' : 'New Alarm'}
                    </span>
                  </div>
                  <h2 className="text-3xl font-black tracking-tight text-theme-text leading-none">
                    {alarm ? 'Configure' : 'Set Alarm'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close"
                  className="mt-1 w-10 h-10 flex items-center justify-center rounded-full glass-pill text-theme-subtext hover:text-theme-text press-spring transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-6 animate-fade-in flex-1">
              {/* Centered 3D Wheel Time Picker */}
              <div className="flex flex-col items-center py-2">
                <p className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext mb-3">
                  Wake-Up Time
                </p>
                <div className="inline-flex items-center justify-center gap-3 p-4 rounded-3xl bg-theme-card border border-theme-card-border shadow-card">
                  {/* Hour */}
                  <div className="flex flex-col items-center w-20">
                    <ScrollPicker
                      items={Array.from({ length: 12 }, (_, i) => String(i + 1))}
                      selectedIndex={hour12 - 1}
                      onChange={(index) => setHour12(index + 1)}
                    />
                    <span className="text-[10px] text-theme-subtext mt-2 uppercase font-extrabold tracking-widest">
                      Hour
                    </span>
                  </div>

                  <span className="text-4xl font-extralight text-theme-subtext pb-5 select-none animate-colon">
                    :
                  </span>

                  {/* Minute */}
                  <div className="flex flex-col items-center w-20">
                    <ScrollPicker
                      items={Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))}
                      selectedIndex={parseInt(minute, 10) || 0}
                      onChange={(index) => setMinute(String(index).padStart(2, '0'))}
                    />
                    <span className="text-[10px] text-theme-subtext mt-2 uppercase font-extrabold tracking-widest">
                      Min
                    </span>
                  </div>

                  {/* AM / PM Segmented Control */}
                  <div className="flex flex-col gap-1.5 ml-1 p-1 rounded-2xl bg-theme-bg border border-theme-border">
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
                          className={`px-4 py-2.5 text-xs font-black rounded-xl press-spring transition-all duration-200 ${
                            isSelected
                              ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                              : 'text-theme-subtext hover:text-theme-text'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Repeat Days Selector */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <label className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext">
                    Repeat Days
                  </label>
                  {/* Quick Presets */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDaysPreset('weekdays')}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-xl bg-theme-card border border-theme-card-border text-theme-subtext hover:text-theme-text press-spring"
                    >
                      Weekdays
                    </button>
                    <button
                      type="button"
                      onClick={() => setDaysPreset('all')}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-xl bg-theme-card border border-theme-card-border text-theme-subtext hover:text-theme-text press-spring"
                    >
                      Everyday
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {DAYS.map((d) => {
                    const isSelected = daysOfWeek.includes(d.val);
                    return (
                      <button
                        key={d.val}
                        type="button"
                        title={d.name}
                        onClick={() => toggleDay(d.val)}
                        className={`h-11 text-xs font-black rounded-2xl press-spring transition-all duration-200 flex flex-col items-center justify-center ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/35 ring-1 ring-blue-400/40'
                            : 'bg-theme-card text-theme-subtext border border-theme-card-border hover:text-theme-text hover:bg-theme-card/80'
                        }`}
                      >
                        <span>{d.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Alarm Label */}
              <div>
                <label className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext block mb-2">
                  Alarm Label
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={30}
                  placeholder="e.g. Morning Rise"
                  className="w-full px-4 py-3.5 text-sm font-semibold rounded-2xl bg-theme-card border border-theme-card-border text-theme-text placeholder:text-theme-muted focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
                />
              </div>

              {/* Auto-Assigned Wake-Up Challenge */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext">
                    Wake-Up Challenge
                  </label>
                  <span className="text-[10px] font-extrabold text-blue-500 uppercase tracking-wider">
                    Auto-Assigned by App
                  </span>
                </div>
                {(() => {
                  const currentMeta = TASK_META[assignedTask] || TASK_META['PUSHUP_MATH'];
                  return (
                    <div className="p-4 rounded-2xl bg-theme-card border border-theme-card-border shadow-sm flex items-center justify-between">
                      <div className="flex items-center gap-3.5 min-w-0 pr-2">
                        <div
                          className={`p-2.5 rounded-xl ${currentMeta.bg} ${currentMeta.text} border ${currentMeta.border} shrink-0`}
                        >
                          {currentMeta.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-theme-text truncate">
                              {currentMeta.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0">
                              Active Task
                            </span>
                          </div>
                          <p className="text-[11px] text-theme-subtext mt-0.5 font-medium leading-snug">
                            {currentMeta.desc}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          Haptics.selection();
                          setAssignedTask((prev) => getRandomAutoTask(prev));
                        }}
                        className="p-2.5 rounded-xl glass-pill text-theme-subtext hover:text-blue-500 press-spring transition-colors shrink-0"
                        title="Auto-assign another task among 5 tasks"
                      >
                        <Shuffle size={16} />
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Volume Ramp & Pre-alarm */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-theme-border">
                <div>
                  <label className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext block mb-1.5">
                    Volume Ramp
                  </label>
                  <select
                    value={rampDuration}
                    onChange={(e) => {
                      Haptics.tick();
                      setRampDuration(Number(e.target.value));
                    }}
                    className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-2xl bg-theme-card border border-theme-card-border text-theme-text focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    <option value={15} className="bg-theme-card text-theme-text">15 seconds</option>
                    <option value={30} className="bg-theme-card text-theme-text">30 seconds</option>
                    <option value={60} className="bg-theme-card text-theme-text">60 seconds</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold tracking-widest uppercase text-theme-subtext block mb-1.5">
                    Pre-Alarm
                  </label>
                  <select
                    value={preAlarmMinutes}
                    onChange={(e) => {
                      Haptics.tick();
                      setPreAlarmMinutes(Number(e.target.value));
                    }}
                    className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-2xl bg-theme-card border border-theme-card-border text-theme-text focus:outline-none focus:border-blue-500 transition-colors"
                  >
                    <option value={0} className="bg-theme-card text-theme-text">Off</option>
                    <option value={5} className="bg-theme-card text-theme-text">5 mins before</option>
                    <option value={10} className="bg-theme-card text-theme-text">10 mins before</option>
                    <option value={15} className="bg-theme-card text-theme-text">15 mins before</option>
                  </select>
                </div>
              </div>

              {/* Page 1 Actions */}
              <div className="flex items-center gap-3 pt-3 pb-2">
                {alarm && onDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      Haptics.heavy();
                      onDelete(alarm.id);
                    }}
                    className="w-13 h-13 p-3.5 flex items-center justify-center rounded-2xl bg-theme-card border border-theme-card-border text-theme-subtext hover:text-red-500 shrink-0 press-spring transition-colors"
                    title="Delete alarm"
                  >
                    <Trash2 size={18} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveFinal}
                  className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-black tracking-wide flex items-center justify-center gap-2 press-pop shadow-lg shadow-blue-500/30"
                >
                  <span>{alarm ? 'Save Changes' : 'Confirm & Set Alarm'}</span>
                </button>
              </div>
            </div>
          </div>
      </div>
    </div>
  );
};
