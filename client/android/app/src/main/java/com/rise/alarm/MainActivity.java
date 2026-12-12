package com.rise.alarm;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "RiseMainActivity";
    private static final int CAMERA_PERMISSION_CODE = 101;
    private PermissionRequest pendingPermissionRequest = null;

    public static volatile boolean isForegroundActive = false;
    public static volatile boolean isRequestingPermission = false;

    private NetworkMonitor.NetworkStatusListener networkListener;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register custom plugins BEFORE super.onCreate()
        registerPlugin(AlarmSchedulerPlugin.class);
        registerPlugin(GoogleAuthPlugin.class);

        super.onCreate(savedInstanceState);

        setupWebViewPermissionHandler();
        configureScreenAndKeyguard();
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        initNetworkMonitoring();
        handleAlarmIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        isForegroundActive = true;
        configureScreenAndKeyguard();
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        setupWebViewPermissionHandler();
        if (AlarmService.isServiceRunning || AlarmTriggerHandler.isRinging()) {
            AlarmTriggerHandler.enforceMaxAlarmVolume(this, false);
        }
    }

    @Override
    public void onPause() {
        isForegroundActive = false;
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && (AlarmService.isServiceRunning || AlarmTriggerHandler.isRinging())) {
            configureScreenAndKeyguard();
            AlarmTriggerHandler.enforceMaxAlarmVolume(this, false);
        }
    }

    private void setupWebViewPermissionHandler() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                WebSettings settings = webView.getSettings();
                settings.setMediaPlaybackRequiresUserGesture(false);

                webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        runOnUiThread(() -> {
                            try {
                                Log.d(TAG, "WebView onPermissionRequest: " + java.util.Arrays.toString(request.getResources()));
                                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                    pendingPermissionRequest = request;
                                    isRequestingPermission = true;
                                    ActivityCompat.requestPermissions(MainActivity.this, new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_CODE);
                                    Log.d(TAG, "WebView camera permission pending user dialog");
                                    return;
                                }
                                request.grant(request.getResources());
                                Log.d(TAG, "WebView onPermissionRequest: GRANTED immediately");
                            } catch (Exception e) {
                                Log.e(TAG, "Error in onPermissionRequest", e);
                            }
                        });
                    }
                });
                Log.d(TAG, "setupWebViewPermissionHandler configured successfully");
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to setup WebView WebChromeClient", e);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        configureScreenAndKeyguard();
        handleAlarmIntent(intent);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (AlarmTriggerHandler.handleRingingVolumeKey(this, event)) {
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (networkListener != null) {
            NetworkMonitor.getInstance(this).removeListener(networkListener);
            networkListener = null;
        }
    }

    private void configureScreenAndKeyguard() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        );

        // Only dismiss keyguard automatically when the lockscreen has no PIN/Pattern/Biometric lock.
        // Calling requestDismissKeyguard on a secured lockscreen pops the OS unlock prompt ON TOP
        // of MainActivity, which steals window focus and lets hardware Volume Down bypass our trap.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked() && !km.isKeyguardSecure()) {
                km.requestDismissKeyguard(this, null);
            }
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
    }

    private void initNetworkMonitoring() {
        networkListener = isOnline -> {
            Log.d(TAG, "Dispatching networkStatusChanged event: isOnline=" + isOnline);
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().post(() -> {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('networkStatusChanged', { detail: { isOnline: " + isOnline + " } }));",
                            null
                        );
                    }
                });
            }
        };
        NetworkMonitor.getInstance(this).addListener(networkListener);
    }

    /**
     * When AlarmService or AlarmTriggerHandler launches the activity with alarm extras,
     * extract all task configuration and inject JavaScript to trigger the task screen in the WebView.
     */
    private void handleAlarmIntent(Intent intent) {
        if (intent == null) return;
        boolean fromAlarmService = intent.getBooleanExtra("fromAlarmService", false);
        String alarmId = intent.getStringExtra("alarmId");

        // Process only if fromAlarmService flag is present or AlarmService is actively running or direct player is ringing or pending alarm exists
        boolean hasPending = AlarmSchedulerPlugin.getPendingAlarmData() != null;
        if (!fromAlarmService && !AlarmService.isServiceRunning && !AlarmTriggerHandler.isRinging() && !hasPending) {
            Log.d(TAG, "handleAlarmIntent: Ignoring intent because no alarm is active or pending (regular app open)");
            return;
        }

        if (alarmId == null || alarmId.trim().isEmpty()) {
            com.getcapacitor.JSObject pending = AlarmSchedulerPlugin.getPendingAlarmData();
            if (pending != null) {
                alarmId = pending.optString("alarmId", null);
            }
        }

        if (alarmId == null || alarmId.trim().isEmpty()) {
            Log.d(TAG, "handleAlarmIntent: alarmId extra is missing or blank, skipping");
            return;
        }

        String alarmTime = intent.getStringExtra("alarmTime");
        String alarmLabel = intent.getStringExtra("alarmLabel");
        String dismissalType = intent.getStringExtra("dismissalType");
        int pushupTarget = intent.getIntExtra("pushupTarget", 10);
        int rampDuration = intent.getIntExtra("rampDuration", 30);

        // Task configuration: recover concrete task from pending data or active alarm prefs if intent extra was RANDOM or missing
        com.getcapacitor.JSObject pending = AlarmSchedulerPlugin.getPendingAlarmData();
        if ((dismissalType == null || dismissalType.trim().isEmpty() || "RANDOM".equalsIgnoreCase(dismissalType)) && pending != null) {
            String pendingType = pending.optString("dismissalType", null);
            if (pendingType != null && !pendingType.trim().isEmpty() && !"RANDOM".equalsIgnoreCase(pendingType)) {
                dismissalType = pendingType;
                Log.d(TAG, "handleAlarmIntent: recovered concrete dismissalType from pending: " + dismissalType);
            }
        }
        if (dismissalType == null || dismissalType.trim().isEmpty() || "RANDOM".equalsIgnoreCase(dismissalType)) {
            android.content.SharedPreferences actPrefs = getSharedPreferences(AlarmService.PREF_ACTIVE_ALARM, Context.MODE_PRIVATE);
            String savedType = actPrefs.getString(AlarmService.KEY_DISMISSAL_TYPE, null);
            if (savedType != null && !savedType.trim().isEmpty() && !"RANDOM".equalsIgnoreCase(savedType)) {
                dismissalType = savedType;
                Log.d(TAG, "handleAlarmIntent: recovered concrete dismissalType from active alarm prefs: " + dismissalType);
            }
        }

        if (dismissalType == null || dismissalType.trim().isEmpty() || "RANDOM".equalsIgnoreCase(dismissalType)) {
            dismissalType = AlarmTriggerHandler.pickRandomTask();
            Log.d(TAG, "handleAlarmIntent: fallback dismissalType resolved randomly to: " + dismissalType);
        }
        if (pushupTarget <= 0) {
            Log.w(TAG, "handleAlarmIntent: pushupTarget <= 0, defaulting to 10");
            pushupTarget = 10;
        }
        if (alarmTime == null || alarmTime.trim().isEmpty()) {
            alarmTime = "07:00";
        }
        if (alarmLabel == null || alarmLabel.trim().isEmpty()) {
            alarmLabel = "Rise Alarm";
        }

        // CRITICAL: Clear all extras immediately so this intent never replays on config change or recents restart
        intent.removeExtra("fromAlarmService");
        intent.removeExtra("alarmId");
        intent.removeExtra("alarmTime");
        intent.removeExtra("alarmLabel");
        intent.removeExtra("dismissalType");
        intent.removeExtra("pushupTarget");
        intent.removeExtra("rampDuration");
        setIntent(new Intent(this, MainActivity.class));

        Log.d(TAG, "Handling alarm intent: id=" + alarmId + ", task=" + dismissalType + ", target=" + pushupTarget);
        configureScreenAndKeyguard();
        AlarmTriggerHandler.enforceMaxAlarmVolume(this, false);

        final String finalAlarmId = alarmId;
        final String finalAlarmTime = alarmTime;
        final String finalAlarmLabel = alarmLabel;
        final String finalDismissalType = dismissalType;
        final int finalPushupTarget = pushupTarget;
        final int finalRampDuration = rampDuration;

        // Store into AlarmSchedulerPlugin so TypeScript can synchronously/asynchronously query it upon startup
        AlarmSchedulerPlugin.setPendingAlarm(finalAlarmId, finalAlarmTime, finalAlarmLabel, finalDismissalType, finalPushupTarget, finalRampDuration);

        Runnable dispatchRunnable = () -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                String js = String.format(
                    "window.dispatchEvent(new CustomEvent('nativeAlarmFired', { detail: { " +
                    "alarmId: '%s', alarmTime: '%s', alarmLabel: '%s', " +
                    "dismissalType: '%s', pushupTarget: %d, rampDuration: %d } }));",
                    finalAlarmId.replace("'", "\\'"),
                    finalAlarmTime.replace("'", "\\'"),
                    finalAlarmLabel.replace("'", "\\'"),
                    finalDismissalType.replace("'", "\\'"),
                    finalPushupTarget,
                    finalRampDuration
                );
                getBridge().getWebView().evaluateJavascript(js, null);
                Log.d(TAG, "Dispatched nativeAlarmFired event with full task config for: " + finalAlarmId);
            }
        };

        Handler handler = new Handler(Looper.getMainLooper());
        for (int delayMs : new int[]{0, 400, 1000, 2000, 3500}) {
            handler.postDelayed(dispatchRunnable, delayMs);
        }
    }



    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_CODE) {
            isRequestingPermission = false;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                if (pendingPermissionRequest != null) {
                    try {
                        pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
                        Log.d(TAG, "Granted pendingPermissionRequest after user approved dialog");
                    } catch (Exception e) {
                        Log.e(TAG, "Error granting pending permission request", e);
                    }
                    pendingPermissionRequest = null;
                }
            } else {
                if (pendingPermissionRequest != null) {
                    try {
                        pendingPermissionRequest.deny();
                    } catch (Exception ignored) {}
                    pendingPermissionRequest = null;
                }
            }
        }
    }
}
