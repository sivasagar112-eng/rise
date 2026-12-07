import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Smartphone, Check, Sparkles } from 'lucide-react';
import { synth } from '../../services/WebAudioSynth';

interface ClickShakeViewProps {
  onComplete: () => void;
}

const TOTAL_TAPS = 100;
const TOTAL_SHAKES = 5;

export const ClickShakeView: React.FC<ClickShakeViewProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'TAPPING' | 'TRANSITION' | 'SHAKING' | 'COMPLETED'>('TAPPING');
  const [tapCount, setTapCount] = useState<number>(0);
  const [shakeCount, setShakeCount] = useState<number>(0);
  const [isPressing, setIsPressing] = useState<boolean>(false);
  const [permissionRequested, setPermissionRequested] = useState<boolean>(false);

  const completedRef = useRef(false);
  const lastTapTimeRef = useRef<number>(0);
  const lastShakeTimeRef = useRef<number>(0);
  const lastXRef = useRef<number>(0);
  const lastYRef = useRef<number>(0);
  const lastZRef = useRef<number>(0);

  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // Finish challenge
  const handleFinalSuccess = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setPhase('COMPLETED');
    synth.playSuccessTone();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([80, 50, 80, 50, 160]);
    }
    setTimeout(() => {
      onCompleteRef.current();
    }, 1000);
  }, []);

  // 1. PHASE: TAPPING (100 Taps)
  const handleTap = useCallback((e?: React.SyntheticEvent) => {
    if (phase !== 'TAPPING' || completedRef.current) return;
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const now = performance.now();
    // Anti-macro / bounce: 15ms minimum between taps (allows fast two-thumb tapping up to 15+ taps/sec)
    if (now - lastTapTimeRef.current < 15) return;
    lastTapTimeRef.current = now;

    setTapCount((prev) => {
      const next = prev + 1;

      // Haptic and audio feedback per tap
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(10);
      }
      synth.playTapTone(600 + (next % 25) * 12);

      // Milestone feedback at 25, 50, 75
      if (next === 25 || next === 50 || next === 75) {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([20, 20, 40]);
        }
      }

      // 100 Taps reached!
      if (next >= TOTAL_TAPS) {
        setPhase('TRANSITION');
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([100, 40, 100]);
        }
        synth.playRepChirp();

        // Switch to SHAKING phase
        setTimeout(() => {
          setPhase('SHAKING');
        }, 800);
      }

      return next;
    });
  }, [phase]);

  // 2. PHASE: SHAKING (5 Shakes)
  const registerShake = useCallback(() => {
    if (completedRef.current) return;

    setShakeCount((prev) => {
      const next = prev + 1;

      synth.playShakeChirp();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([50, 30, 70]);
      }

      if (next >= TOTAL_SHAKES) {
        handleFinalSuccess();
      }

      return next;
    });
  }, [handleFinalSuccess]);

  // Accelerometer listener for shaking
  useEffect(() => {
    if (phase !== 'SHAKING' || completedRef.current) return;

    // Request iOS device motion permission if required
    if (
      !permissionRequested &&
      typeof (DeviceMotionEvent as any) !== 'undefined' &&
      typeof (DeviceMotionEvent as any).requestPermission === 'function'
    ) {
      setPermissionRequested(true);
      (DeviceMotionEvent as any).requestPermission().catch(() => {});
    }

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      if (completedRef.current) return;

      const acc = event.acceleration || event.accelerationIncludingGravity;
      if (!acc) return;

      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;

      const deltaX = Math.abs(x - lastXRef.current);
      const deltaY = Math.abs(y - lastYRef.current);
      const deltaZ = Math.abs(z - lastZRef.current);

      lastXRef.current = x;
      lastYRef.current = y;
      lastZRef.current = z;

      const totalDelta = deltaX + deltaY + deltaZ;
      const now = performance.now();

      // Detection threshold: totalDelta > 13 m/s² with 350ms cooldown between shakes
      if (totalDelta > 13 && now - lastShakeTimeRef.current > 350) {
        lastShakeTimeRef.current = now;
        registerShake();
      }
    };

    window.addEventListener('devicemotion', handleDeviceMotion, { passive: true });

    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
    };
  }, [phase, permissionRequested, registerShake]);

  // Calculations for progress ring (224px viewBox, r=100)
  const circleRadius = 100;
  const circumference = 2 * Math.PI * circleRadius;
  const strokeDashoffset = circumference - (tapCount / TOTAL_TAPS) * circumference;

  return (
    <div className="w-full flex flex-col items-center justify-between gap-section select-none text-center animate-fade-in">
      {phase === 'COMPLETED' ? (
        <div className="flex flex-col items-center justify-center my-8 gap-gutter-md animate-scale-in">
          <div className="w-24 h-24 rounded-full bg-m3-secondary text-white dark:bg-m3-secondary-container dark:text-m3-on-secondary-container flex items-center justify-center shadow-card">
            <Check className="w-12 h-12" strokeWidth={2.75} />
          </div>
          <h2 className="font-headline text-headline-md text-m3-text">Alarm dismissed</h2>
          <p className="font-body text-body-md text-m3-subtext">
            100 taps and 5 shakes completed. Good morning.
          </p>
        </div>
      ) : phase === 'TRANSITION' ? (
        <div className="flex flex-col items-center justify-center my-10 gap-gutter-md animate-scale-in">
          <div className="w-20 h-20 rounded-full bg-m3-pill text-m3-tertiary flex items-center justify-center animate-bounce shadow-card">
            <Sparkles className="w-10 h-10" />
          </div>
          <h2 className="font-headline text-headline-md text-m3-text">100 taps completed</h2>
          <p className="font-body text-body-md text-m3-subtext animate-pulse">
            Now vigorously shake your phone 5 times.
          </p>
        </div>
      ) : phase === 'SHAKING' ? (
        <>
          <div className="w-full flex flex-col items-center text-center gap-gutter-xl animate-fade-in">
            <div className="flex flex-col items-center gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-m3-text text-balance">
                Shake your phone
              </h2>
              <p className="font-body text-body-md text-m3-subtext text-pretty">
                Shake vigorously {TOTAL_SHAKES - shakeCount} more{' '}
                {TOTAL_SHAKES - shakeCount === 1 ? 'time' : 'times'}.
              </p>
            </div>

            {/* Central Tactile Visual Card */}
            <div className="w-40 h-40 rounded-xl bg-m3-card flex flex-col items-center justify-center gap-gutter-sm animate-[wiggle_0.4s_ease-in-out_infinite]">
              <Smartphone
                className="w-12 h-12 text-m3-primary-text dark:text-m3-tertiary"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span className="font-label text-label-md text-m3-text">Shake it</span>
            </div>

            {/* 5 Shake Progress Steps */}
            <div className="w-full flex flex-col items-center gap-gutter-md">
              <div className="w-full grid grid-cols-5 gap-gutter-sm">
                {Array.from({ length: TOTAL_SHAKES }).map((_, idx) => {
                  const isDone = idx < shakeCount;
                  return (
                    <div
                      key={idx}
                      className={`h-14 rounded-lg flex items-center justify-center transition-all duration-300 ${
                        isDone
                          ? 'bg-m3-secondary text-white dark:bg-m3-secondary-container dark:text-m3-on-secondary-container'
                          : 'bg-m3-card text-m3-subtext'
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-5 h-5" strokeWidth={2.75} aria-hidden="true" />
                      ) : (
                        <span className="font-mono text-mono-md tabular-nums">{idx + 1}</span>
                      )}
                    </div>
                  );
                })}
              </div>

              <span className="font-mono text-mono-md text-m3-text tabular-nums">
                {shakeCount} of {TOTAL_SHAKES} shakes
              </span>
            </div>
          </div>

          {/* Sequence Footer */}
          <footer className="w-full pt-gutter-md">
            <div className="w-full rounded-lg bg-m3-card px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-m3-subtext">Final wake-up step</span>
              <span className="font-label text-label-md text-m3-primary-text tabular-nums">
                Part 2 of 2
              </span>
            </div>
          </footer>
        </>
      ) : (
        <>
          <div className="w-full flex flex-col items-center text-center gap-gutter-xl animate-fade-in">
            <div className="flex flex-col items-center gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-m3-text text-balance">
                Tap {TOTAL_TAPS} times
              </h2>
              <p className="font-body text-body-md text-m3-subtext text-pretty">
                Tap the button as fast as you can to silence the alarm.
              </p>
            </div>

            {/* Interactive Circular Tap Target */}
            <div className="relative flex items-center justify-center select-none">
              <svg
                className="w-56 h-56 -rotate-90 pointer-events-none"
                viewBox="0 0 224 224"
                aria-hidden="true"
              >
                <circle
                  cx="112"
                  cy="112"
                  r={circleRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className="text-m3-pill"
                />
                <circle
                  cx="112"
                  cy="112"
                  r={circleRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="text-m3-primary-btn transition-all duration-state-change ease-state-change"
                />
              </svg>

              <button
                type="button"
                onPointerDown={(e) => {
                  setIsPressing(true);
                  handleTap(e);
                }}
                onPointerUp={() => setIsPressing(false)}
                onPointerLeave={() => setIsPressing(false)}
                aria-label="Tap to count wake-up progress"
                style={{ touchAction: 'manipulation' }}
                className={`absolute w-44 h-44 rounded-full bg-m3-primary-btn text-m3-on-primary-btn flex flex-col items-center justify-center gap-gutter-xs transition-transform duration-state-change ease-state-change hover:bg-m3-primary-btn-hover cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn ${
                  isPressing ? 'scale-95' : 'scale-100 active:scale-95'
                }`}
              >
                <span className="font-display text-display-lg-mobile tabular-nums">
                  {tapCount}
                </span>
                <span className="font-mono text-mono-md opacity-90 tabular-nums">
                  / {TOTAL_TAPS} taps
                </span>
              </button>
            </div>

            <div className="inline-flex items-center gap-gutter-sm rounded-full bg-m3-pill px-gutter-lg py-gutter-sm">
              <span className="font-mono text-mono-md text-m3-text tabular-nums">
                {TOTAL_TAPS - tapCount === 0
                  ? 'Tap challenge complete'
                  : `${TOTAL_TAPS - tapCount} taps remaining`}
              </span>
            </div>
          </div>

          {/* Bottom Challenge Sequence Footer */}
          <footer className="w-full pt-gutter-md">
            <div className="w-full rounded-lg bg-m3-card px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <Smartphone className="w-4 h-4 text-m3-primary-text shrink-0" aria-hidden="true" />
                <span className="font-body text-body-md text-m3-text">
                  Next: Shake phone {TOTAL_SHAKES} times
                </span>
              </div>
              <span className="font-label text-label-md text-m3-subtext tabular-nums">
                1 of 2
              </span>
            </div>
          </footer>
        </>
      )}
    </div>
  );
};
