import React, { useState, useEffect, useRef } from 'react';
import { Alarm, DismissalType } from '../../types/alarm';
import { synth } from '../../services/WebAudioSynth';
import { PushupCameraView } from '../dismissal/PushupCameraView';
import { MathChallengeView } from '../dismissal/MathChallengeView';
import { BrightnessCameraView } from '../dismissal/BrightnessCameraView';
import { ClickShakeView } from '../dismissal/ClickShakeView';
import { ObjectMatchCameraView } from '../dismissal/ObjectMatchCameraView';
import { BellRing, Volume2 } from 'lucide-react';
import { formatTime12h } from '../../utils/timeFormat';
import { Haptics } from '../../services/HapticFeedback';
import { isConcreteAutoTask, pickRandomAutoTask } from '../../utils/taskRandomizer';

interface RingingScreenProps {
  alarm: Alarm;
  onDismissVerified: () => void;
}

interface VolumeProgressBarProps {
  rampDurationSeconds?: number;
}

const VolumeProgressBar: React.FC<VolumeProgressBarProps> = ({ rampDurationSeconds = 30 }) => {
  const [volumeProgress, setVolumeProgress] = useState<number>(0);
  const startTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    startTimeRef.current = Date.now();
    const durationMs = Math.max(5, rampDurationSeconds || 30) * 1000;

    const update = () => {
      if (synth.isPlaying) {
        setVolumeProgress(synth.getRampProgress());
      } else {
        const elapsed = Date.now() - startTimeRef.current;
        const progress = Math.min(100, Math.round((elapsed / durationMs) * 100));
        setVolumeProgress(progress);
      }
    };

    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [rampDurationSeconds]);

  return (
    <div className="w-full rounded-full bg-m3-pill px-gutter-lg py-gutter-md flex items-center gap-gutter-md">
      <Volume2 className="w-4 h-4 text-m3-subtext shrink-0" aria-hidden="true" />
      <div className="flex-1 h-2 rounded-full bg-m3-surface-high overflow-hidden">
        <div
          className="h-full rounded-full bg-m3-primary-btn transition-all duration-300"
          style={{ width: `${volumeProgress}%` }}
        />
      </div>
      <span className="font-mono text-mono-md text-m3-text tabular-nums shrink-0">
        {volumeProgress}%
      </span>
    </div>
  );
};

export const RingingScreen: React.FC<RingingScreenProps> = ({
  alarm,
  onDismissVerified,
}) => {
  const [effectiveDismissalType] = useState<DismissalType>(() => {
    if (
      alarm.dismissalType &&
      alarm.dismissalType !== 'RANDOM' &&
      isConcreteAutoTask(alarm.dismissalType)
    ) {
      return alarm.dismissalType;
    }
    return pickRandomAutoTask();
  });

  const handleAllTasksDone = React.useCallback(() => {
    Haptics.success();
    onDismissVerified();
  }, [onDismissVerified]);

  const { timeStr, period } = formatTime12h(alarm.time);

  if (effectiveDismissalType === 'OBJECT_MATCH') {
    return <ObjectMatchCameraView onComplete={handleAllTasksDone} />;
  }

  const isClickShake =
    effectiveDismissalType === 'CLICK_SHAKE' ||
    (effectiveDismissalType as string) === 'FACE_AWAY';

  return (
    <div className="fixed inset-0 z-50 bg-m3-bg text-m3-text overflow-y-auto animate-fade-in select-none">
      <div className="min-h-screen w-full max-w-md mx-auto bg-m3-bg px-page-margin pt-[max(32px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] flex flex-col justify-between gap-section">
        {/* Top Status, Time & Volume */}
        <header className="flex flex-col items-center text-center gap-gutter-lg">
          <div className="inline-flex items-center gap-gutter-sm rounded-full bg-m3-pill px-gutter-lg py-gutter-sm">
            <BellRing className="w-3.5 h-3.5 text-m3-error animate-bounce shrink-0" aria-hidden="true" />
            <span className="font-label text-label-md text-m3-text">Wake up · Zero snooze</span>
          </div>

          <div className="flex flex-col items-center gap-gutter-xs">
            <div className="flex items-baseline gap-gutter-sm">
              <h1 className="font-display text-display-lg-mobile text-m3-text tabular-nums">
                {timeStr}
              </h1>
              <span className="font-label text-label-lg text-m3-subtext">{period}</span>
            </div>
            <p className="font-body text-body-md text-m3-subtext">
              {alarm.label || 'Alarm'} · Alarm ringing
            </p>
          </div>

          <VolumeProgressBar rampDurationSeconds={alarm.rampDuration || 30} />
        </header>

        {/* Core Wake-Up Challenge */}
        <main className="flex-1 flex flex-col items-center justify-center w-full">
          {effectiveDismissalType === 'BRIGHTNESS' ? (
            <BrightnessCameraView onComplete={handleAllTasksDone} />
          ) : isClickShake ? (
            <ClickShakeView onComplete={handleAllTasksDone} />
          ) : effectiveDismissalType === 'MATH' ? (
            <MathChallengeView totalQuestions={3} onComplete={handleAllTasksDone} />
          ) : (
            <PushupCameraView targetReps={10} onComplete={handleAllTasksDone} />
          )}
        </main>

        {/* Sequence Footer for non-ClickShake challenges */}
        {!isClickShake && (
          <footer className="flex flex-col items-center text-center gap-gutter-sm pt-gutter-md">
            <div className="w-full rounded-lg bg-m3-card px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-m3-subtext">
                Complete challenge to silence
              </span>
              <span className="font-label text-label-md text-m3-primary-text">No snooze</span>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};
