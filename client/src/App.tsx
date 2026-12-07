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
    <div className="min-h-screen w-full max-w-md mx-auto bg-m3-bg text-m3-text flex flex-col font-body select-none">
      {/* Top App Shell Header & Hero Clock */}
      <Header
        theme={theme}
        alarms={alarms}
        activeTab={activeTab}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onNewAlarm={() => {
          Haptics.medium();
          setEditingAlarm(null);
          setIsEditorOpen(true);
        }}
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
      <main className="flex-1 w-full px-page-margin pb-28">
        {/* Tab 1: Alarms */}
        {activeTab === 'ALARM' && (
          <div className="animate-fade-in flex flex-col gap-gutter-xl">
            {/* Background Reliability Alert Banner */}
            {!backgroundReady && !bannerDismissed && (
              <div className="rounded-lg bg-m3-card p-gutter-xl flex items-center justify-between gap-gutter-md animate-slide-down">
                <div
                  onClick={() => setIsSettingsOpen(true)}
                  className="flex items-center gap-gutter-md flex-1 min-w-0 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-lg bg-m3-surface-high text-m3-tertiary flex items-center justify-center shrink-0">
                    <ShieldAlert size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-m3-text truncate">
                      Background setup needed
                    </p>
                    <p className="font-body text-body-md text-m3-subtext truncate">
                      Allow alarms when phone is locked
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <button
                    type="button"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await AlarmNotificationService.requestOverlayPermission();
                      setTimeout(checkBackgroundStatus, 1500);
                    }}
                    className="px-gutter-md py-gutter-xs rounded-full bg-m3-primary-btn text-m3-on-primary-btn font-label text-label-md hover:bg-m3-primary-btn-hover"
                  >
                    Allow
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setBannerDismissed(true);
                      localStorage.setItem('rise_bg_banner_dismissed', 'true');
                    }}
                    aria-label="Dismiss banner"
                    className="p-1.5 rounded-full text-m3-subtext hover:text-m3-text"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            )}

            {alarms.length === 0 ? (
              <div className="rounded-xl bg-m3-card p-section flex flex-col items-center text-center gap-gutter-lg animate-fade-in">
                <div className="w-16 h-16 rounded-full bg-m3-surface-high text-m3-subtext flex items-center justify-center">
                  <BellOff size={28} />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <h3 className="font-headline text-headline-md text-m3-text">
                    No alarms scheduled
                  </h3>
                  <p className="font-body text-body-md text-m3-subtext max-w-[260px]">
                    Set a no-snooze alarm with push-ups, light, or math to wake up energized.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    Haptics.medium();
                    setEditingAlarm(null);
                    setIsEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-gutter-sm rounded-full bg-m3-primary-btn text-m3-on-primary-btn px-gutter-xl py-gutter-md font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-m3-primary-btn-hover active:scale-95"
                >
                  <Plus size={18} strokeWidth={2.3} />
                  <span>Create first alarm</span>
                </button>
              </div>
            ) : (
              (() => {
                const activeAlarms = alarms.filter((a) => a.isEnabled);
                const inactiveAlarms = alarms.filter((a) => !a.isEnabled);
                const openEdit = (a: Alarm) => {
                  setEditingAlarm(a);
                  setIsEditorOpen(true);
                };

                return (
                  <div className="flex flex-col gap-section pb-section">
                    {activeAlarms.length > 0 && (
                      <section aria-label="Active alarms" className="flex flex-col gap-gutter-md">
                        <div className="flex items-center justify-between">
                          <h2 className="font-label text-label-md text-m3-subtext">Active</h2>
                          <span className="font-mono text-mono-md text-m3-subtext tabular-nums">
                            {activeAlarms.length}
                          </span>
                        </div>
                        <div className="flex flex-col gap-gutter-md">
                          {activeAlarms.map((alarm) => (
                            <AlarmCard
                              key={alarm.id}
                              alarm={alarm}
                              onToggle={handleToggleAlarm}
                              onEdit={openEdit}
                              onDelete={handleDeleteAlarm}
                            />
                          ))}
                        </div>
                      </section>
                    )}

                    {inactiveAlarms.length > 0 && (
                      <section aria-label="Inactive alarms" className="flex flex-col gap-gutter-md">
                        <div className="flex items-center justify-between">
                          <h2 className="font-label text-label-md text-m3-subtext">Inactive</h2>
                          <span className="font-mono text-mono-md text-m3-subtext tabular-nums">
                            {inactiveAlarms.length}
                          </span>
                        </div>
                        <div className="flex flex-col gap-gutter-md">
                          {inactiveAlarms.map((alarm) => (
                            <AlarmCard
                              key={alarm.id}
                              alarm={alarm}
                              onToggle={handleToggleAlarm}
                              onEdit={openEdit}
                              onDelete={handleDeleteAlarm}
                            />
                          ))}
                        </div>
                      </section>
                    )}
                  </div>
                );
              })()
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
          className="fixed inset-0 z-50 bg-m3-bg animate-fade-in overflow-y-auto"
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
