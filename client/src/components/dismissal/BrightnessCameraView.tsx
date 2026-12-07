import React, { useEffect, useRef, useState } from 'react';
import { SunMedium, Check } from 'lucide-react';

interface BrightnessCameraViewProps {
  onComplete: () => void;
}

export const BrightnessCameraView: React.FC<BrightnessCameraViewProps> = ({ onComplete }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const sustainedMsRef = useRef(0);
  const lastTsRef = useRef(performance.now());

  const [brightnessValue, setBrightnessValue] = useState(0);
  const [brightnessProgress, setBrightnessProgress] = useState(0);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const handleManualDone = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setBrightnessProgress(100);
    setTimeout(() => {
      streamRef.current?.getTracks().forEach(t => t.stop());
      onCompleteRef.current();
    }, 400);
  };

  useEffect(() => {
    let isCurrentEffect = true;
    let mounted = true;

    const tick = () => {
      if (!mounted || completedRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const W = 160, H = 120;
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, W, H);
          const { data } = ctx.getImageData(0, 0, W, H);
          let totalLum = 0;
          let sampledCount = 0;
          let centerBrightCount = 0;
          let centerCount = 0;
          let brightPixelCount = 0;
          let veryBrightPixelCount = 0;

          // Center hotspot region (inner 40% of frame)
          const cxMin = Math.round(W * 0.30);
          const cxMax = Math.round(W * 0.70);
          const cyMin = Math.round(H * 0.25);
          const cyMax = Math.round(H * 0.75);

          for (let y = 0; y < H; y += 2) {
            for (let x = 0; x < W; x += 2) {
              const idx = (y * W + x) * 4;
              const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
              totalLum += lum;
              sampledCount++;

              if (x >= cxMin && x <= cxMax && y >= cyMin && y <= cyMax) {
                centerCount++;
                if (lum >= 200) centerBrightCount++;
              }

              if (lum >= 200) brightPixelCount++;
              if (lum >= 235) veryBrightPixelCount++;
            }
          }

          const avgLum = Math.round(totalLum / (sampledCount || 1));
          const brightPercent = Math.round((brightPixelCount / (sampledCount || 1)) * 100);
          const veryBrightPercent = Math.round((veryBrightPixelCount / (sampledCount || 1)) * 100);
          const centerBrightPercent = Math.round((centerBrightCount / (centerCount || 1)) * 100);

          const now = performance.now();
          const delta = Math.min(200, now - lastTsRef.current);
          lastTsRef.current = now;

          // BRIGHT LIGHT SOURCE DETECTION:
          // Detects a genuine bright light source (bulb, lamp, tube light) even when the
          // rest of the frame is dark. Uses hotspot detection rather than whole-frame average.
          //
          // Condition 1: Center of frame has a bright hotspot (>= 25% of center pixels are very bright)
          // Condition 2: Significant portion of frame is saturated bright (>= 8% pixels at 200+)
          // Condition 3: Overall frame is quite bright (high average luminance, e.g. well-lit room)
          // Condition 4: Strong saturation cluster (>= 5% of all pixels are near-white 235+)
          const isBrightLight =
            (centerBrightPercent >= 25) ||
            (brightPercent >= 8 && avgLum >= 60) ||
            (avgLum >= 140) ||
            (veryBrightPercent >= 5);

          sustainedMsRef.current = isBrightLight
            ? sustainedMsRef.current + delta
            : Math.max(0, sustainedMsRef.current - delta * 1.5);

          const progress = Math.min(100, Math.round((sustainedMsRef.current / 1800) * 100));
          setBrightnessValue(avgLum);
          setBrightnessProgress(progress);

          if (progress >= 100 && !completedRef.current) {
            completedRef.current = true;
            setTimeout(() => {
              streamRef.current?.getTracks().forEach(t => t.stop());
              onCompleteRef.current();
            }, 500);
            return;
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    const initCamera = async () => {
      setCameraError(null);
      // Clean up any existing stream before creating a new one
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      let attempts = 0;
      const maxAttempts = 3;

      const attemptGetUserMedia = async (): Promise<MediaStream> => {
        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error('Camera API not available');
        }
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          });
        } catch {
          return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
      };

      while (attempts < maxAttempts && isCurrentEffect && mounted) {
        attempts++;
        try {
          console.log(`[BrightnessCamera] Requesting camera access (attempt ${attempts}/${maxAttempts})...`);
          const stream = await attemptGetUserMedia();

          if (!isCurrentEffect || !mounted) {
            console.log('[BrightnessCamera] Effect cancelled during getUserMedia, stopping stream');
            stream.getTracks().forEach(t => t.stop());
            return;
          }

          streamRef.current = stream;
          const video = videoRef.current;
          if (video) {
            video.srcObject = stream;
            video.setAttribute('playsinline', 'true');
            video.setAttribute('webkit-playsinline', 'true');
            video.muted = true;

            const tryPlay = () => {
              if (!video || !isCurrentEffect) return;
              video.play().catch(e => {
                console.warn('[BrightnessCamera] Video play deferred:', e);
                setTimeout(() => {
                  if (isCurrentEffect && mounted && video.paused) {
                    video.play().catch(() => {});
                  }
                }, 400);
              });
            };

            video.onloadedmetadata = tryPlay;
            video.onloadeddata = tryPlay;
            video.oncanplay = tryPlay;
            tryPlay();
          }

          rafRef.current = requestAnimationFrame(tick);
          console.log('[BrightnessCamera] Camera successfully started');
          return;
        } catch (err: any) {
          console.error(`[BrightnessCamera] Camera init attempt ${attempts} failed:`, {
            name: err?.name,
            message: err?.message,
          });

          if (attempts < maxAttempts && isCurrentEffect && mounted) {
            await new Promise(resolve => setTimeout(resolve, 500));
          } else if (isCurrentEffect && mounted) {
            setCameraError(
              err?.name === 'NotAllowedError'
                ? 'Camera permission denied.'
                : 'Camera hardware busy or unavailable.'
            );
          }
        }
      }
    };

    initCamera();

    return () => {
      isCurrentEffect = false;
      mounted = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [facingMode]);

  return (
    <div className="w-full flex flex-col items-center select-none text-center">
      <div className="flex items-center space-x-2 text-xs uppercase tracking-wider text-theme-subtext mb-2 font-semibold">
        <SunMedium size={14} className="text-yellow-400" />
        <span>LIGHT DETECTION</span>
      </div>

      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-theme-text mb-1">
        Point at Bright Light
      </h2>
      <p className="text-xs text-theme-subtext max-w-xs mb-4">
        Point camera directly at a bright light bulb, lamp, or ceiling light
      </p>

      {/* Viewfinder */}
      <div className="relative w-full max-w-xs aspect-4/3 bg-black rounded-2xl border-2 border-theme-border overflow-hidden mb-4 shadow-lg">
        {cameraError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-white bg-neutral-900">
            <p className="text-xs font-semibold mb-3">{cameraError}</p>
            <button
              onClick={handleManualDone}
              className="px-4 py-2 bg-yellow-500 text-black rounded-xl text-xs font-bold"
            >
              Confirm Lights Are On
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover opacity-85"
            />
            <canvas ref={canvasRef} className="hidden" />

            <div className="absolute inset-0 pointer-events-none p-3 flex flex-col justify-between">
              <div className="flex justify-between items-start w-full">
                <button
                  onClick={() => setFacingMode(prev => prev === 'environment' ? 'user' : 'environment')}
                  className="pointer-events-auto p-2 bg-black/50 hover:bg-black/70 rounded-full text-white transition-colors backdrop-blur-md"
                  aria-label="Switch Camera"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/><path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5"/><circle cx="12" cy="12" r="3"/><path d="m18 22-3-3 3-3"/><path d="m6 2 3 3-3 3"/></svg>
                </button>
                <div className="text-right text-[10px] font-medium text-white/80 bg-black/40 px-2 py-0.5 rounded">
                  Luminance: {brightnessValue}
                </div>
              </div>

              <div className="text-center text-xs font-semibold text-white bg-black/60 backdrop-blur-sm py-1.5 px-2 rounded-lg">
                {brightnessProgress > 0
                  ? '☀️ Bright Light Detected — Hold Steady!'
                  : brightnessValue < 40
                  ? 'Too Dim — Aim directly at light bulb'
                  : 'Searching for bright light source...'}
              </div>
            </div>

            {brightnessProgress >= 100 && (
              <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center animate-fade-in">
                <Check size={48} className="text-green-400 mb-2" />
                <span className="text-sm font-bold tracking-wider text-white uppercase">
                  Room Light Verified
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sustained Progress Bar */}
      <div className="w-full max-w-xs mb-gutter-lg">
        <div className="flex justify-between font-label text-label-md text-m3-subtext mb-gutter-xs">
          <span>Hold duration</span>
          <span className="font-mono text-mono-md text-m3-text tabular-nums">
            {brightnessProgress}%
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-m3-pill overflow-hidden">
          <div
            className="h-full bg-m3-primary-btn rounded-full transition-all duration-150"
            style={{ width: `${brightnessProgress}%` }}
          />
        </div>
      </div>

      {/* Manual completion fallback */}
      <button
        type="button"
        onClick={handleManualDone}
        className="rounded-full bg-m3-card px-gutter-lg py-gutter-sm font-label text-label-md text-m3-text hover:bg-m3-surface active:scale-95 transition-colors duration-state-change"
      >
        Lights are on (confirm)
      </button>
    </div>
  );
};
