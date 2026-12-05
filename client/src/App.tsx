import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useTheme } from './hooks/useTheme';
import { StorageService } from './services/StorageService';
import { Alarm, WakeLogItem } from './types/alarm';
import { useAlarmScheduler } from './hooks/useAlarmScheduler';
import { Header } from './components/layout/Header';
import { BottomNav, TabType } from './components/layout/BottomNav';
import { AlarmCard } from './components/alarm/AlarmCard';
import { DynamicIslandAlarm } from './components/common/DynamicIslandAlarm';
import { NextAlarmToast, ToastMessage } from './components/common/NextAlarmToast';
import { useBackNavigation } from './hooks/useBackNavigation';
import { getTimeUntilAlarm } from './utils/timeFormat';
import { api } from './api/client';
import { BellOff, ShieldAlert, X, Plus } from 'lucide-react';
import { AlarmNotificationService } from './services/AlarmNotificationService';
import { GoogleAuthService } from './services/GoogleAuthService';
import { Haptics } from './services/HapticFeedback';
import { App as CapApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { OnboardingScreen } from './components/onboarding/OnboardingScreen';
import { pickRandomAutoTask } from './utils/taskRandomizer';

// Lazy-load heavy screens to make initial app launch near instantaneous
const AlarmEditorModal = lazy(() => import('./components/alarm/AlarmEditorModal').then((m) => ({ default: m.AlarmEditorModal })));
const RingingScreen = lazy(() => import('./components/ringing/RingingScreen').then((m) => ({ default: m.RingingScreen })));
const ProfileScreen = lazy(() => import('./components/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const SettingsScreen = lazy(() => import('./components/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));

export const App: React.FC = () => {
  const { theme, toggleTheme } = useTheme();

  // Start with user-defined alarms (empty by default)
  const [alarms, setAlarms] = useState<Alarm[]>(() => StorageService.getAlarms());

  const [activeTab, setActiveTab] = useState<TabType>('ALARM');
  const [editingAlarm, setEditingAlarm] = useState<Alarm | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    const user = StorageService.getUser();
    return !StorageService.hasSeenOnboarding() || !user?.name;
  });
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    return localStorage.getItem('rise_bg_banner_dismissed') === 'true';
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [backgroundReady, setBackgroundReady] = useState<boolean>(true);

  // If onboarding was already completed previously, ensure notification permissions are ready
  useEffect(() => {
    if (StorageService.hasSeenOnboarding()) {
      LocalNotifications.requestPermissions().catch(() => {});
    }
  }, []);

  const checkBackgroundStatus = React.useCallback(async () => {
    try {
      const status = await AlarmNotificationService.getBackgroundPermissionStatus();
      // If user enabled display over apps (canDrawOverlays) or allGranted is true, background ringing is ready!
      const ready = Boolean(status.canDrawOverlays || status.allGranted);
      setBackgroundReady(ready);
    } catch {
      setBackgroundReady(true);
    }
  }, []);

  useEffect(() => {
    checkBackgroundStatus();

    const onResume = () => {
      checkBackgroundStatus();
    };

    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onResume();
    });

    const listenerPromise = CapApp.addListener('appStateChange', (state) => {
      if (state.isActive) {
        onResume();
      }
    });

    return () => {
      window.removeEventListener('focus', onResume);
      listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, [checkBackgroundStatus]);

  const showToast = React.useCallback((text: string, icon: 'clock' | 'info' = 'clock') => {
    setToast({
      id: String(Date.now()),
      text,
      icon,
    });
  }, []);

  const handleAlarmTrigger = React.useCallback((triggeredAlarm: Alarm) => {
    console.log(`[Rise Engine] Alarm triggered: ${triggeredAlarm.time}`);
  }, []);

  // Alarm Scheduler Hook
  const {
    activeRingingAlarm,
    testAlarmImmediately,
    completeDismissal,
    clearDismissal,
  } = useAlarmScheduler({
    alarms,
    onAlarmTrigger: handleAlarmTrigger,
  });

  // Professional Android back button & edge swipe-to-go-back gesture handling
  useBackNavigation({
    activeRingingAlarm,
    isEditorOpen,
    closeEditor: React.useCallback(() => {
      setIsEditorOpen(false);
      setEditingAlarm(null);
    }, []),
    isSettingsOpen,
    closeSettings: React.useCallback(() => setIsSettingsOpen(false), []),
    showOnboarding: isOnboardingOpen,
    closeOnboarding: React.useCallback(() => {}, []),
    activeTab,
    setActiveTab,
    showToast,
  });

  // Auto-restore Google user session on app launch if available while preserving name and age
  useEffect(() => {
    const existing = StorageService.getUser();
    if ((!existing || !existing.isGoogleLinked) && GoogleAuthService.isAvailable()) {
      GoogleAuthService.getCurrentUser()
        .then((currentUser) => {
          if (currentUser?.uid) {
            const profile = {
              id: currentUser.uid,
              email: currentUser.email || existing?.email || '',
              name: existing?.name || currentUser.displayName || currentUser.email?.split('@')[0] || 'User',
              age: existing?.age || 24,
              photoUrl: currentUser.photoUrl || existing?.photoUrl || '',
              token: 'firebase-' + currentUser.uid,
              isGoogleLinked: true,
            };
            StorageService.saveUser(profile as any);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Sync with remote server on mount if logged in
  useEffect(() => {
    const user = StorageService.getUser();
    if (user?.token) {
      api.getAlarms()
        .then((res) => {
          if (res.alarms) {
            setAlarms(res.alarms);
            StorageService.saveAlarms(res.alarms);
          }
        })
        .catch((err) => {
          console.warn('Using local offline alarms:', err);
        });
    }
  }, []);

  // Alarm CRUD (Memoized callbacks for O(1) renders)
  const handleToggleAlarm = React.useCallback(async (id: string) => {
    setAlarms((prevAlarms) => {
      let justEnabledAlarm: Alarm | undefined;
      const updated = prevAlarms.map((a) => {
        if (a.id === id) {
          const nextState = !a.isEnabled;
          const updatedAlarm: Alarm = {
            ...a,
            isEnabled: nextState,
            dismissalType: nextState ? pickRandomAutoTask(a.dismissalType) : a.dismissalType,
          };
          if (nextState) {
            justEnabledAlarm = updatedAlarm;
          }
          return updatedAlarm;
        }
        return a;
      });
      StorageService.saveAlarms(updated);

      if (justEnabledAlarm) {
        clearDismissal(justEnabledAlarm.id);
        const { formattedText } = getTimeUntilAlarm(
          justEnabledAlarm.time,
          justEnabledAlarm.daysOfWeek
        );
        showToast(formattedText, 'clock');
      }

      const user = StorageService.getUser();
      if (user?.token) {
        api.toggleAlarm(id).catch(() => {});
      }

      return updated;
    });
  }, [clearDismissal, showToast]);

  const handleSaveAlarm = React.useCallback(async (alarm: Alarm) => {
    if (alarm.isEnabled) {
      clearDismissal(alarm.id);
    }

    const updatedAlarms = StorageService.addOrUpdateAlarm(alarm);
    setAlarms(updatedAlarms);
    setIsEditorOpen(false);
    setEditingAlarm(null);

    if (alarm.isEnabled) {
      const { formattedText } = getTimeUntilAlarm(alarm.time, alarm.daysOfWeek);
      showToast(formattedText, 'clock');
    }

    const user = StorageService.getUser();
    if (user?.token) {
      try {
        const existing = updatedAlarms.find((a) => a.id === alarm.id);
        if (existing) {
          await api.updateAlarm(alarm.id, alarm);
        } else {
          await api.createAlarm(alarm);
        }
      } catch (e) {
        console.warn('Alarm cloud sync error:', e);
      }
    }
  }, [clearDismissal, showToast]);

  const handleDeleteAlarm = React.useCallback(async (id: string) => {
    const updated = StorageService.deleteAlarm(id);
    setAlarms(updated);
    setIsEditorOpen(false);
    setEditingAlarm(null);

    const user = StorageService.getUser();
    if (user?.token) {
      api.deleteAlarm(id).catch(() => {});
    }
  }, []);

  // Ringing & Dismissal Verification
  const handleDismissVerified = React.useCallback(async () => {
    const { alarm, responseTimeSeconds } = completeDismissal();
    if (!alarm) return;

    const logItem: WakeLogItem = {
      id: `log-${Date.now()}`,
      alarmId: alarm.id,
      scheduledTime: new Date().toISOString(),
      dismissedAt: new Date().toISOString(),
      responseTimeSeconds,
      dismissalType: alarm.dismissalType,
      success: true,
    };

    StorageService.addWakeLog(logItem);

    // Bug #4 fix: Handle one-time vs repeating alarms after dismissal
    const isOneTimeAlarm = !alarm.daysOfWeek || alarm.daysOfWeek.length === 0;
    if (isOneTimeAlarm) {
      // One-time alarm: disable it after it has been dismissed
      const updatedAlarms = alarms.map((a) =>
        a.id === alarm.id ? { ...a, isEnabled: false } : a
      );
      setAlarms(updatedAlarms);
      StorageService.saveAlarms(updatedAlarms);
    } else {
      // Repeating alarm: keep it enabled and assign a fresh random task for the next occurrence
      const nextTask = pickRandomAutoTask(alarm.dismissalType);
      const updatedAlarms = alarms.map((a) =>
        a.id === alarm.id ? { ...a, dismissalType: nextTask } : a
      );
      setAlarms(updatedAlarms);
      StorageService.saveAlarms(updatedAlarms);
    }

    const user = StorageService.getUser();
    if (user?.token) {
      api.recordDismissal({
        alarmId: alarm.id,
        scheduledTime: logItem.scheduledTime,
        responseTimeSeconds,
        dismissalType: alarm.dismissalType,
        success: true,
      }).catch(() => {});
    }
  }, [completeDismissal, alarms]);

  // First-Time Onboarding: render immediately without background screen flash
  if (isOnboardingOpen) {
    return (
      <div className="min-h-screen bg-theme-bg text-theme-text select-none">
        <OnboardingScreen
          onComplete={(user) => {
            setIsOnboardingOpen(false);
            showToast(`Welcome to Rise, ${user.name}!`, 'info');
          }}
        />
        <NextAlarmToast toast={toast} onDismiss={() => setToast(null)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-theme-bg text-theme-text flex flex-col font-sans select-none">
      {/* Top Header with theme toggle on top right */}
      <Header
        theme={theme}
        alarms={alarms}
        activeTab={activeTab}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onInstantTest={() => {
          const target = alarms[0] || {
            id: 'demo-test',
            time: '07:00',
            label: 'Test Wake-Up',
            daysOfWeek: [],
            dismissalType: pickRandomAutoTask(),
            pushupTarget: 10,
            referenceDescriptor: null,
            rampDuration: 20,
            preAlarmEnabled: false,
            isEnabled: true,
          };
          testAlarmImmediately(target);
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-md mx-auto px-4 pb-24">
        {/* Tab 1: Alarms */}
        {activeTab === 'ALARM' && (
          <div className="animate-fade-in">
            {/* Background Reliability Alert Banner */}
            {!backgroundReady && !bannerDismissed && (
              <div
                className="mb-4 p-4 rounded-2xl flex items-center justify-between animate-slide-down"
                style={{
                  background: 'linear-gradient(135deg, rgba(245,158,11,0.12), rgba(234,88,12,0.08))',
                  border: '1px solid rgba(245,158,11,0.25)',
                }}
              >
                <div
                  onClick={() => setIsSettingsOpen(true)}
                  className="flex items-center gap-3 flex-1 cursor-pointer mr-3"
                >
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                    <ShieldAlert size={17} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-amber-200">Background Ringing Setup Needed</p>
                    <p className="text-[11px] text-amber-300/70 mt-0.5">Tap to allow alarms when phone is locked</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await AlarmNotificationService.requestOverlayPermission();
                      setTimeout(checkBackgroundStatus, 1500);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-bold"
                  >
                    Auto-Fix
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setBannerDismissed(true);
                      localStorage.setItem('rise_bg_banner_dismissed', 'true');
                    }}
                    className="p-1.5 rounded-lg text-amber-400/60 hover:text-amber-300"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            )}

            {alarms.length === 0 ? (
              <div className="py-16 flex flex-col items-center text-center gap-5 animate-fade-in">
                <div
                  className="w-24 h-24 rounded-[32px] flex items-center justify-center animate-float card-premium"
                  style={{
                    background: 'var(--color-card)',
                    border: '1px solid var(--color-card-border)',
                  }}
                >
                  <BellOff size={36} className="text-theme-subtext" />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-theme-text tracking-tight">
                    No alarms scheduled
                  </h3>
                  <p className="text-xs text-theme-subtext mt-1 max-w-[240px] leading-relaxed">
                    Set a no-snooze alarm with push-ups, light, or math to wake up energized.
                  </p>
                </div>
                <button
                  onClick={() => {
                    Haptics.medium();
                    setEditingAlarm(null);
                    setIsEditorOpen(true);
                  }}
                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-black tracking-wide shadow-lg shadow-blue-500/25 press-pop flex items-center gap-2"
                >
                  <Plus size={16} strokeWidth={2.6} />
                  <span>Create First Alarm</span>
                </button>
              </div>
            ) : (
              alarms.map((alarm) => (
                <AlarmCard
                  key={alarm.id}
                  alarm={alarm}
                  onToggle={handleToggleAlarm}
                  onEdit={(a) => {
                    setEditingAlarm(a);
                    setIsEditorOpen(true);
                  }}
                  onDelete={handleDeleteAlarm}
                />
              ))
            )}
          </div>
        )}

        {/* Tab 2: Profile */}
        {activeTab === 'PROFILE' && (
          <Suspense fallback={null}>
            <div className="animate-fade-in">
              <ProfileScreen />
            </div>
          </Suspense>
        )}
      </main>

      {/* Centered Floating Action Button & Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewAlarm={() => {
          setEditingAlarm(null);
          setIsEditorOpen(true);
        }}
      />

      {/* Alarm Editor Modal */}
      {isEditorOpen && (
        <Suspense fallback={null}>
          <AlarmEditorModal
            key={editingAlarm ? editingAlarm.id : 'new-alarm'}
            alarm={editingAlarm}
            onSave={handleSaveAlarm}
            onDelete={handleDeleteAlarm}
            onClose={() => {
              setIsEditorOpen(false);
              setEditingAlarm(null);
            }}
          />
        </Suspense>
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-theme-bg animate-fade-in overflow-y-auto"
        >
          <Suspense fallback={null}>
            <SettingsScreen
              theme={theme}
              onToggleTheme={toggleTheme}
              onClose={() => setIsSettingsOpen(false)}
            />
          </Suspense>
        </div>
      )}

      {/* Dynamic Island Banner (iPhone Style Floating Pill) */}
      {activeRingingAlarm && (
        <DynamicIslandAlarm alarm={activeRingingAlarm} />
      )}

      {/* Ringing Screen (Strict No-Snooze Challenge) */}
      {activeRingingAlarm && (
        <Suspense fallback={null}>
          <RingingScreen
            alarm={activeRingingAlarm}
            onDismissVerified={handleDismissVerified}
          />
        </Suspense>
      )}



      {/* Next Alarm Countdown Toast Pill (Floating at Bottom) */}
      <NextAlarmToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};
