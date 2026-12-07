import React, { useState } from 'react';
import { synth } from '../../services/WebAudioSynth';
import {
  Sun,
  Moon,
  Volume2,
  X,
  FileAudio,
  Bell,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AlarmNotificationService } from '../../services/AlarmNotificationService';
import { Haptics } from '../../services/HapticFeedback';

interface SettingsScreenProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onClose: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  theme,
  onToggleTheme,
  onClose,
}) => {
  const [customRingtoneName, setCustomRingtoneName] = useState<string | null>(
    localStorage.getItem('rise_custom_ringtone_name')
  );
  const [isPlayingAudioTest, setIsPlayingAudioTest] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string>('Untested');
  const [notificationStatus, setNotificationStatus] = useState<string>('Untested');
  const [batteryStatus, setBatteryStatus] = useState<string>('Checking…');
  const [exactAlarmStatus, setExactAlarmStatus] = useState<string>('Checking…');
  const [fullScreenStatus, setFullScreenStatus] = useState<string>('Checking…');
  const [overlayStatus, setOverlayStatus] = useState<string>('Checking…');
  const [manufacturer, setManufacturer] = useState<string>('');
  const [autoConfiguring, setAutoConfiguring] = useState<boolean>(false);
  const [allReliabilityReady, setAllReliabilityReady] = useState<boolean>(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [notificationTesting, setNotificationTesting] = useState(false);

  // Haptic & Sound Feedback states
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(() =>
    Haptics.isHapticsEnabled()
  );
  const [audioClicksEnabled, setAudioClicksEnabled] = useState<boolean>(() =>
    Haptics.isAudioClicksEnabled()
  );

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const testVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const testStreamRef = React.useRef<MediaStream | null>(null);

  const refreshPermissions = React.useCallback(async () => {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') {
        setNotificationStatus('Granted ✓');
      }

      const status = await AlarmNotificationService.getBackgroundPermissionStatus();
      setBatteryStatus(status.isBatteryIgnored ? 'Unrestricted ✓' : 'Optimized ⚠️');
      setExactAlarmStatus(status.canExact ? 'Allowed ✓' : 'Disabled ⚠️');
      setFullScreenStatus(status.canFullScreen ? 'Allowed ✓' : 'Disabled ⚠️');
      setOverlayStatus(status.canDrawOverlays ? 'Allowed ✓' : 'Disabled ⚠️');
      setManufacturer(
        status.manufacturer
          ? status.manufacturer.charAt(0).toUpperCase() +
              status.manufacturer.slice(1).toLowerCase()
          : ''
      );
      setAllReliabilityReady(status.allGranted);
    } catch (e) {
      console.warn('Error probing permissions:', e);
    }
  }, []);

  // Probe hardware and permission status on mount
  React.useEffect(() => {
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        const hasActiveCam = devices.some((d) => d.kind === 'videoinput' && d.label !== '');
        if (hasActiveCam) {
          setCameraStatus('Granted ✓');
        }
      }).catch(() => {});
    }

    refreshPermissions();
  }, [refreshPermissions]);

  const handlePickRingtone = () => {
    Haptics.light();
    fileInputRef.current?.click();
  };

  const handleRingtoneSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('audio/')) {
      alert('Please select an audio file (mp3, wav, ogg, etc.)');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('File too large. Please select a ringtone under 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      localStorage.setItem('rise_custom_ringtone_url', dataUrl);
      localStorage.setItem('rise_custom_ringtone_name', file.name);
      setCustomRingtoneName(file.name);
      Haptics.success();
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveRingtone = () => {
    Haptics.heavy();
    localStorage.removeItem('rise_custom_ringtone_url');
    localStorage.removeItem('rise_custom_ringtone_name');
    setCustomRingtoneName(null);
  };

  const handleTestAudio = () => {
    Haptics.medium();
    if (isPlayingAudioTest) {
      synth.stopAlarm();
      setIsPlayingAudioTest(false);
    } else {
      setIsPlayingAudioTest(true);
      synth.startAlarm(10);
      setTimeout(() => {
        synth.stopAlarm();
        setIsPlayingAudioTest(false);
      }, 5000);
    }
  };

  const handleToggleHaptics = () => {
    const next = !hapticsEnabled;
    setHapticsEnabled(next);
    Haptics.setHapticsEnabled(next);
    if (next) Haptics.medium();
  };

  const handleToggleAudioClicks = () => {
    const next = !audioClicksEnabled;
    setAudioClicksEnabled(next);
    Haptics.setAudioClicksEnabled(next);
    if (next) Haptics.selection();
  };

  const handleTestCamera = async () => {
    Haptics.light();
    setIsCameraModalOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      testStreamRef.current = stream;
      if (testVideoRef.current) {
        testVideoRef.current.srcObject = stream;
        testVideoRef.current.play().catch(() => {});
      }
      setCameraStatus('Granted ✓');
    } catch (err) {
      console.warn('Camera test error:', err);
      setCameraStatus('Denied ✗');
    }
  };

  const handleCloseCameraTest = () => {
    Haptics.light();
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((t) => t.stop());
      testStreamRef.current = null;
    }
    setIsCameraModalOpen(false);
  };

  const handleTestNotification = async () => {
    Haptics.light();
    setNotificationTesting(true);
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display === 'granted') {
        setNotificationStatus('Granted ✓');
        await AlarmNotificationService.showRingingNotification({
          id: 'test-alarm',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          label: 'Test Wake-Up',
          daysOfWeek: [],
          dismissalType: 'PUSHUP_MATH',
          pushupTarget: 10,
          referenceDescriptor: null,
          rampDuration: 20,
          preAlarmEnabled: false,
          isEnabled: true,
        });
      } else {
        setNotificationStatus('Denied ✗');
      }
    } catch (err) {
      console.warn('Notification test error:', err);
    } finally {
      setTimeout(() => setNotificationTesting(false), 2000);
    }
  };

  const handleAutoConfigureReliability = async () => {
    Haptics.medium();
    setAutoConfiguring(true);
    try {
      await AlarmNotificationService.autoConfigureReliability();
      setTimeout(async () => {
        await refreshPermissions();
        setAutoConfiguring(false);
      }, 1500);
    } catch (e) {
      console.error('autoConfigureReliability error:', e);
      setAutoConfiguring(false);
    }
  };

  const handleRequestBatteryExemption = async () => {
    Haptics.light();
    await AlarmNotificationService.requestBatteryOptimizationExemption();
    setTimeout(refreshPermissions, 1500);
  };

  const handleRequestExactAlarm = async () => {
    Haptics.light();
    await AlarmNotificationService.requestExactAlarmPermission();
    setTimeout(refreshPermissions, 1500);
  };

  const handleRequestFullScreen = async () => {
    Haptics.light();
    await AlarmNotificationService.requestFullScreenIntentPermission();
    setTimeout(refreshPermissions, 1500);
  };

  const handleRequestOverlay = async () => {
    Haptics.light();
    await AlarmNotificationService.requestOverlayPermission();
    setTimeout(refreshPermissions, 1500);
  };

  const statusTone = (val: string) => {
    if (val.includes('Granted') || val.includes('Allowed') || val.includes('Unrestricted')) {
      return 'text-m3-secondary';
    }
    if (val.includes('Denied')) return 'text-m3-error';
    if (val.includes('Optimized') || val.includes('Disabled')) return 'text-m3-tertiary';
    return 'text-m3-subtext';
  };

  return (
    <div className="min-h-screen w-full max-w-md mx-auto bg-m3-bg px-page-margin pt-[max(24px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] flex flex-col gap-section select-none">
      {/* Hidden audio file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleRingtoneSelected}
        className="hidden"
      />

      {/* Contextual Header */}
      <header className="flex items-start justify-between gap-gutter-md pt-2">
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-m3-primary-text">Rise settings</span>
          <h1 className="font-headline text-headline-lg-mobile text-m3-text">Preferences</h1>
          <p className="font-body text-body-md text-m3-subtext text-pretty">
            Fine-tune alarms, haptics, audio, and background reliability.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            Haptics.light();
            onClose();
          }}
          aria-label="Close preferences"
          className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-m3-header-btn text-m3-text transition-colors duration-state-change ease-state-change hover:bg-m3-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn"
        >
          <X className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
      </header>

      {/* Settings Sections */}
      <main className="flex flex-col gap-gutter-xl pb-section">
        {/* Theme & Appearance */}
        <section aria-label="Theme and appearance" className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-md text-m3-subtext px-gutter-xs">Appearance</h2>
          <div className="rounded-lg bg-m3-card p-gutter-xl flex items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-title text-title-md text-m3-text">Color theme</span>
              <span className="font-body text-body-md text-m3-subtext">
                {theme === 'dark' ? 'Obsidian dark mode' : 'Slate light mode'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                Haptics.selection();
                onToggleTheme();
              }}
              className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 transition-colors duration-state-change ease-state-change hover:bg-m3-surface-highest active:scale-95"
            >
              {theme === 'dark' ? (
                <>
                  <Moon className="w-4 h-4 text-m3-primary-text" aria-hidden="true" />
                  <span>Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4 text-m3-primary-text" aria-hidden="true" />
                  <span>Light</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Tactile & Haptic Experience */}
        <section aria-label="Tactile and haptic experience" className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-md text-m3-subtext px-gutter-xs">
            Tactile &amp; haptics
          </h2>
          <div className="rounded-lg bg-m3-card divide-y divide-m3-outline-variant/40">
            <div
              onClick={handleToggleHaptics}
              className="p-gutter-xl flex items-center justify-between gap-gutter-lg cursor-pointer"
            >
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Haptic vibration</span>
                <span className="font-body text-body-md text-m3-subtext text-pretty">
                  Tactile pulses on clicks, dials, and alarms.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hapticsEnabled}
                aria-label="Toggle haptic vibration"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleHaptics();
                }}
                className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn ${
                  hapticsEnabled ? 'bg-m3-primary-btn' : 'bg-m3-toggle-off'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 rounded-full transition-transform duration-state-change ease-state-change ${
                    hapticsEnabled
                      ? 'translate-x-6 bg-m3-toggle-thumb-on'
                      : 'translate-x-0 bg-m3-toggle-thumb-off'
                  }`}
                />
              </button>
            </div>

            <div
              onClick={handleToggleAudioClicks}
              className="p-gutter-xl flex items-center justify-between gap-gutter-lg cursor-pointer"
            >
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">
                  Mechanical micro-clicks
                </span>
                <span className="font-body text-body-md text-m3-subtext text-pretty">
                  Subtle audio clicks for scroll wheels and buttons.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioClicksEnabled}
                aria-label="Toggle mechanical micro-clicks"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleAudioClicks();
                }}
                className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-state-change ease-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-m3-primary-btn ${
                  audioClicksEnabled ? 'bg-m3-primary-btn' : 'bg-m3-toggle-off'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 rounded-full transition-transform duration-state-change ease-state-change ${
                    audioClicksEnabled
                      ? 'translate-x-6 bg-m3-toggle-thumb-on'
                      : 'translate-x-0 bg-m3-toggle-thumb-off'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* Ringtone & Sound */}
        <section aria-label="Ringtone and sound" className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-md text-m3-subtext px-gutter-xs">
            Ringtone &amp; sound
          </h2>
          <div className="rounded-lg bg-m3-card divide-y divide-m3-outline-variant/40">
            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-title text-title-md text-m3-text">Alarm sound</span>
                <span className="font-body text-body-md text-m3-subtext truncate">
                  {customRingtoneName || 'Rise Wake Audio · Continuous loop'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleTestAudio}
                className={`inline-flex items-center gap-gutter-xs rounded-full px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 transition-colors duration-state-change ease-state-change ${
                  isPlayingAudioTest
                    ? 'bg-m3-error-container text-m3-on-error-container'
                    : 'bg-m3-surface-high text-m3-text hover:bg-m3-surface-highest'
                }`}
              >
                <Volume2 className="w-4 h-4 text-m3-primary-text" aria-hidden="true" />
                <span>{isPlayingAudioTest ? 'Stop' : 'Test'}</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <span className="font-title text-title-md text-m3-text">Custom audio file</span>
                <span className="font-body text-body-md text-m3-subtext truncate">
                  {customRingtoneName ? 'Custom ringtone active' : 'Upload MP3 or audio'}
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs shrink-0">
                {customRingtoneName && (
                  <button
                    type="button"
                    onClick={handleRemoveRingtone}
                    aria-label="Remove custom ringtone"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-m3-error-container text-m3-on-error-container hover:opacity-90"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePickRingtone}
                  className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 transition-colors duration-state-change ease-state-change hover:bg-m3-surface-highest"
                >
                  <FileAudio className="w-4 h-4 text-m3-primary-text" aria-hidden="true" />
                  <span>Choose file</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Hardware & System Permissions */}
        <section aria-label="Hardware and system permissions" className="flex flex-col gap-gutter-sm">
          <h2 className="font-label text-label-md text-m3-subtext px-gutter-xs">
            Hardware &amp; permissions
          </h2>

          {/* Status Callout */}
          <div className="rounded-lg bg-m3-card p-gutter-xl flex items-start justify-between gap-gutter-md">
            <div className="flex items-start gap-gutter-md">
              {allReliabilityReady ? (
                <CheckCircle2 className="w-5 h-5 text-m3-secondary shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-m3-tertiary shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">
                  {allReliabilityReady ? 'Alarms ready' : 'Setup recommended'}
                </span>
                <p className="font-body text-body-md text-m3-subtext text-pretty">
                  {manufacturer
                    ? `Alarms on ${manufacturer} devices require background & lock-screen access.`
                    : 'Alarms will ring and wake your screen even when your phone is locked or sleeping.'}
                </p>
              </div>
            </div>

            {!allReliabilityReady && (
              <button
                type="button"
                onClick={handleAutoConfigureReliability}
                disabled={autoConfiguring}
                className="inline-flex items-center rounded-full bg-m3-primary-btn text-m3-on-primary-btn px-gutter-md py-gutter-xs font-label text-label-md shrink-0 hover:bg-m3-primary-btn-hover disabled:opacity-60"
              >
                <span>{autoConfiguring ? 'Checking…' : 'Fix all'}</span>
              </button>
            )}
          </div>

          <div className="rounded-lg bg-m3-card divide-y divide-m3-outline-variant/40">
            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Camera access</span>
                <span className={`font-body text-body-md ${statusTone(cameraStatus)}`}>
                  Status: {cameraStatus}
                </span>
              </div>
              <button
                type="button"
                onClick={handleTestCamera}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 hover:bg-m3-surface-highest"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Test</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Alarm notifications</span>
                <span className={`font-body text-body-md ${statusTone(notificationStatus)}`}>
                  {notificationStatus}
                </span>
              </div>
              <button
                type="button"
                onClick={handleTestNotification}
                disabled={notificationTesting}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 hover:bg-m3-surface-highest disabled:opacity-60"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                <span>{notificationTesting ? 'Sending…' : 'Test'}</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Background reliability</span>
                <span className={`font-body text-body-md ${statusTone(batteryStatus)}`}>
                  Battery saver: {batteryStatus}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestBatteryExemption}
                className={`inline-flex items-center gap-gutter-xs rounded-full px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 ${
                  batteryStatus.includes('Unrestricted')
                    ? 'bg-m3-surface-high text-m3-text hover:bg-m3-surface-highest'
                    : 'bg-m3-primary-btn text-m3-on-primary-btn hover:bg-m3-primary-btn-hover'
                }`}
              >
                <span>{batteryStatus.includes('Unrestricted') ? 'Configure' : 'Allow'}</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Display over apps</span>
                <span className={`font-body text-body-md ${statusTone(overlayStatus)}`}>
                  {overlayStatus.includes('Allowed') ? 'Pop-ups allowed' : `Pop-ups: ${overlayStatus}`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestOverlay}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 hover:bg-m3-surface-highest"
              >
                <span>Configure</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Exact alarm scheduling</span>
                <span className={`font-body text-body-md ${statusTone(exactAlarmStatus)}`}>
                  {exactAlarmStatus.includes('Allowed') ? 'Timing allowed' : `Timing: ${exactAlarmStatus}`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestExactAlarm}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 hover:bg-m3-surface-highest"
              >
                <span>Configure</span>
              </button>
            </div>

            <div className="p-gutter-xl flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-title text-title-md text-m3-text">Lock screen wake</span>
                <span className={`font-body text-body-md ${statusTone(fullScreenStatus)}`}>
                  {fullScreenStatus.includes('Allowed') ? 'Screen UI allowed' : `Screen UI: ${fullScreenStatus}`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRequestFullScreen}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-m3-surface-high text-m3-text px-gutter-lg py-gutter-sm font-label text-label-md shrink-0 hover:bg-m3-surface-highest"
              >
                <span>Configure</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Live Camera Test Modal */}
      {isCameraModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-page-margin animate-fade-in">
          <div className="w-full max-w-xs rounded-xl bg-m3-card border border-m3-outline-variant/40 p-page-margin text-center shadow-card sheet-up">
            <h3 className="font-title text-title-lg text-m3-text mb-1">Camera test</h3>
            <p className="font-body text-body-md text-m3-subtext mb-gutter-lg">
              Live camera feed verification
            </p>
            <div className="relative aspect-4/3 bg-black rounded-lg overflow-hidden mb-gutter-lg">
              <video
                ref={testVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover transform -scale-x-100"
              />
            </div>
            <button
              type="button"
              onClick={handleCloseCameraTest}
              className="w-full py-gutter-md rounded-full bg-m3-primary-btn text-m3-on-primary-btn font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-m3-primary-btn-hover active:scale-95"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
