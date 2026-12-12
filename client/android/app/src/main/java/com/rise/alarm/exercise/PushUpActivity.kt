package com.rise.alarm.exercise

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseDetector
import com.google.mlkit.vision.pose.accurate.AccuratePoseDetectorOptions
import com.rise.alarm.AlarmTriggerHandler
import com.rise.alarm.R
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Native Android Activity for push-up counting using CameraX + ML Kit Pose Detection.
 *
 * Launch with intent extras:
 *   - [EXTRA_TARGET_COUNT] (Int, default 10): number of reps to complete.
 *
 * When the target is reached, sets [Activity.RESULT_OK] and finishes.
 * The calling code can use [Activity.startActivityForResult] or
 * [ActivityResultContracts.StartActivityForResult] to receive the completion signal.
 *
 * This activity is self-contained: it handles camera permission requests,
 * CameraX lifecycle binding, ML Kit initialization, and UI updates.
 */
class PushUpActivity : AppCompatActivity(), SensorEventListener {

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (AlarmTriggerHandler.handleRingingVolumeKey(this, event)) {
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    companion object {
        private const val TAG = "PushUpActivity"
        const val EXTRA_TARGET_COUNT = "target_rep_count"
        const val EXTRA_COMPLETED_COUNT = "completed_count"
        private const val DEFAULT_TARGET = 10

        @Volatile
        @JvmField
        var isForegroundActive: Boolean = false
    }

    // Views
    private lateinit var previewView: PreviewView
    private lateinit var countText: TextView
    private lateinit var statusText: TextView
    private lateinit var permissionOverlay: LinearLayout
    private lateinit var permissionButton: Button

    // Accelerometer anti-cheat: ensures phone is stationary on the floor during push-ups
    private var sensorManager: SensorManager? = null
    private var accelerometer: Sensor? = null
    @Volatile private var isDeviceMoving: Boolean = false
    private var lastMotionTime: Long = 0L

    // Camera
    private lateinit var cameraExecutor: ExecutorService
    private var cameraProvider: ProcessCameraProvider? = null

    // ML Kit
    private var poseDetector: PoseDetector? = null

    // Exercise
    private lateinit var exerciseCounter: PushUpCounter
    private var targetCount: Int = DEFAULT_TARGET

    // Permission handling via modern Activity Result API
    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            showCameraUI()
            startCamera()
        } else {
            showPermissionDenied()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_push_up)

        // Keep screen on and show over lock screen (alarm context)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Boost screen brightness to 100% so display illuminates face and room in the dark
        val lp = window.attributes
        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL
        window.attributes = lp

        // Bind views
        previewView = findViewById(R.id.previewView)
        previewView.scaleType = PreviewView.ScaleType.FILL_CENTER
        countText = findViewById(R.id.countText)
        statusText = findViewById(R.id.statusText)
        permissionOverlay = findViewById(R.id.permissionOverlay)
        permissionButton = findViewById(R.id.permissionButton)

        // Initialize accelerometer anti-cheat (rejects reps if phone is moved in hand)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        accelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        // Initialize exercise counter (pure Kotlin, anti-cheat duration & cooldown)
        exerciseCounter = PushUpCounter(
            targetCount = targetCount,
            minRepDurationMs = 500L,
            repCooldownMs = 600L
        )
        updateCountUI(0)

        // Allow manual rep count by tapping countText or hint
        countText.setOnClickListener { handleManualRep() }
        findViewById<View>(R.id.manualRepHint)?.setOnClickListener { handleManualRep() }

        // Camera executor for ImageAnalysis
        cameraExecutor = Executors.newSingleThreadExecutor()

        // Permission button handler
        permissionButton.setOnClickListener {
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }

        // Check permission and start
        checkCameraPermission()
    }

    private fun checkCameraPermission() {
        when {
            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                    == PackageManager.PERMISSION_GRANTED -> {
                showCameraUI()
                startCamera()
            }
            shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) -> {
                showPermissionRationale()
            }
            else -> {
                cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            }
        }
    }

    private fun showCameraUI() {
        permissionOverlay.visibility = View.GONE
        previewView.visibility = View.VISIBLE
    }

    private fun showPermissionDenied() {
        permissionOverlay.visibility = View.VISIBLE
        previewView.visibility = View.GONE
        val title = permissionOverlay.findViewById<TextView>(R.id.permissionTitle)
        val message = permissionOverlay.findViewById<TextView>(R.id.permissionMessage)
        title.text = "Camera Permission Denied"
        message.text = "Push-up detection requires camera access. Please grant camera permission in Settings."
        permissionButton.text = "Try Again"
    }

    private fun showPermissionRationale() {
        permissionOverlay.visibility = View.VISIBLE
        previewView.visibility = View.GONE
        val title = permissionOverlay.findViewById<TextView>(R.id.permissionTitle)
        val message = permissionOverlay.findViewById<TextView>(R.id.permissionMessage)
        title.text = "Camera Permission Needed"
        message.text = "Push-up detection needs your camera to track your body position and count reps accurately."
        permissionButton.text = "Grant Permission"
    }

    private fun startCamera() {
        val cameraProviderFuture = ProcessCameraProvider.getInstance(this)

        cameraProviderFuture.addListener({
            try {
                val provider = cameraProviderFuture.get()
                cameraProvider = provider
                bindCameraUseCases(provider)
            } catch (e: Exception) {
                Log.e(TAG, "Camera provider initialization failed", e)
                runOnUiThread {
                    statusText.text = "Camera initialization failed"
                }
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun bindCameraUseCases(cameraProvider: ProcessCameraProvider) {
        // Initialize ML Kit Pose Detector (accurate model, STREAM_MODE)
        val options = AccuratePoseDetectorOptions.Builder()
            .setDetectorMode(AccuratePoseDetectorOptions.STREAM_MODE)
            .build()

        poseDetector = PoseDetection.getClient(options)

        // Preview use case
        val preview = Preview.Builder()
            .build()
            .also {
                it.setSurfaceProvider(previewView.surfaceProvider)
            }

        // ImageAnalysis use case
        val imageAnalysis = ImageAnalysis.Builder()
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
            .also { analysis ->
                val detector = poseDetector ?: return
                val analyzer = PoseAnalyzer(
                    poseDetector = detector,
                    exerciseCounter = exerciseCounter,
                    onStateUpdate = { state -> handleStateUpdate(state) },
                    onCompleted = { handleExerciseCompleted() }
                )
                analysis.setAnalyzer(cameraExecutor, analyzer)
            }

        // Use front camera (user facing themselves during push-ups)
        val cameraSelector = CameraSelector.DEFAULT_FRONT_CAMERA

        try {
            // Unbind any existing use cases before rebinding
            cameraProvider.unbindAll()
            val camera = cameraProvider.bindToLifecycle(this, cameraSelector, preview, imageAnalysis)
            Log.d(TAG, "Camera bound successfully")

            // Boost front camera exposure in dim / morning indoor lighting
            try {
                val exposureState = camera.cameraInfo.exposureState
                if (exposureState.isExposureCompensationSupported) {
                    val upper = exposureState.exposureCompensationRange.upper
                    val targetIndex = (upper * 0.6).toInt().coerceAtLeast(1)
                    camera.cameraControl.setExposureCompensationIndex(targetIndex)
                    Log.d(TAG, "Exposure compensation boosted to index $targetIndex of $upper")
                }
            } catch (e: Exception) {
                Log.w(TAG, "Failed to set exposure compensation", e)
            }

            runOnUiThread {
                statusText.text = "Get in position…"
            }
        } catch (e: Exception) {
            Log.e(TAG, "Camera use case binding failed", e)
            runOnUiThread {
                statusText.text = "Camera binding failed"
            }
        }
    }

    private var lastVibratedCount = 0

    private fun triggerHapticFeedback() {
        try {
            val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(80)
            }
        } catch (ignored: Exception) {}
    }

    private fun handleManualRep() {
        if (!exerciseCounter.isCompleted) {
            exerciseCounter.incrementManual()
            updateCountUI(exerciseCounter.currentCount)
            triggerHapticFeedback()
            if (exerciseCounter.isCompleted) {
                handleExerciseCompleted()
            }
        }
    }

    private fun handleStateUpdate(state: ExerciseState) {
        // Must update UI on main thread — this callback comes from the camera executor
        runOnUiThread {
            updateCountUI(state.count)
            statusText.text = state.message
            if (state.count > lastVibratedCount) {
                lastVibratedCount = state.count
                triggerHapticFeedback()
            }
        }
    }

    private fun updateCountUI(count: Int) {
        countText.text = "Push-ups: $count / $targetCount"
    }

    /**
     * Called exactly once when the target rep count is reached.
     * Stops the alarm service, sets the activity result, and finishes.
     */
    private fun handleExerciseCompleted() {
        Log.d(TAG, "Exercise completed: ${exerciseCounter.currentCount} / $targetCount")
        runOnUiThread {
            countText.text = "Complete! ${exerciseCounter.currentCount} / $targetCount"
            statusText.text = "Great job! 💪"

            // Direct native stop of AlarmService so ringing stops immediately
            try {
                com.rise.alarm.AlarmService.stopAlarmService(this@PushUpActivity)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to stop alarm service", e)
            }

            val resultIntent = Intent().apply {
                putExtra(EXTRA_COMPLETED_COUNT, exerciseCounter.currentCount)
            }
            setResult(Activity.RESULT_OK, resultIntent)

            // Short delay so the user sees the "Complete!" message
            countText.postDelayed({
                finish()
            }, 1500)
        }
    }

    override fun onResume() {
        super.onResume()
        isForegroundActive = true
        volumeControlStream = AudioManager.STREAM_ALARM
        accelerometer?.let {
            sensorManager?.registerListener(this, it, SensorManager.SENSOR_DELAY_UI)
        }
    }

    override fun onPause() {
        isForegroundActive = false
        super.onPause()
        sensorManager?.unregisterListener(this)
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event?.sensor?.type == Sensor.TYPE_ACCELEROMETER) {
            val ax = event.values[0]
            val ay = event.values[1]
            val az = event.values[2]
            val magnitude = sqrt((ax * ax + ay * ay + az * az).toDouble())
            val deltaFromGravity = abs(magnitude - SensorManager.GRAVITY_EARTH)

            val now = System.currentTimeMillis()
            // When phone is moved up and down or shaken in hand, deltaFromGravity exceeds 1.6 m/s^2
            if (deltaFromGravity > 1.6) {
                lastMotionTime = now
                if (!isDeviceMoving) {
                    isDeviceMoving = true
                    exerciseCounter.isDeviceMoving = true
                    runOnUiThread {
                        statusText.text = "⚠️ Place phone steady on the floor"
                    }
                }
            } else if (isDeviceMoving && (now - lastMotionTime > 550)) {
                isDeviceMoving = false
                exerciseCounter.isDeviceMoving = false
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    override fun onDestroy() {
        super.onDestroy()
        sensorManager?.unregisterListener(this)
        cameraExecutor.shutdown()
        try {
            poseDetector?.close()
        } catch (e: Exception) {
            Log.w(TAG, "Error closing pose detector", e)
        }
    }
}
