package cn.edu.haust.campusassistant

import android.app.AlarmManager
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaPlayer
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Log
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import cn.edu.haust.campusassistant.alarm.AlarmToneSynthesizer
import cn.edu.haust.campusassistant.alarm.CourseAlarmScheduler
import cn.edu.haust.campusassistant.core.push.PushAlarms
import cn.edu.haust.campusassistant.core.push.PushContract
import cn.edu.haust.campusassistant.core.push.PushNotifications
import java.lang.ref.WeakReference

/**
 * 科小喵 · 每日课表自动真响铃闹钟前台服务。
 * 使用 Android 独立 USAGE_ALARM 闹钟音频通道渐强响铃 + 持续震动，
 * 并内置三层响铃回退链（系统闹钟 MediaPlayer -> Ringtone API -> 内置合成 PCM AudioTrack）
 * 尊重系统闹钟的音量和静音设置，仅在播放器内渐强。
 */
class CourseAlarmService : Service() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var mediaPlayer: MediaPlayer? = null
    private var fallbackRingtone: Ringtone? = null
    private var synthTrack: AudioTrack? = null
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var vibrator: Vibrator? = null
    private var wakeLock: PowerManager.WakeLock? = null

    private var currentAlarmId = PushContract.WAKEUP_NOTIFICATION_ID
    private var currentTitle = "课表闹钟 · 该起床啦"
    private var currentBody = "即将开课，请及时起床准备"
    private var currentSnoozeMinutes = 5
    private var rampStep = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null) {
            stopEverythingAndFinish()
            return START_NOT_STICKY
        }
        when (intent.action) {
            ACTION_DISMISS -> {
                stopEverythingAndFinish()
                return START_NOT_STICKY
            }
            ACTION_SNOOZE -> {
                scheduleSnooze()
                stopEverythingAndFinish()
                return START_NOT_STICKY
            }
        }

        ringing = true
        currentAlarmId = intent.getIntExtra(PushContract.EXTRA_ID, PushContract.WAKEUP_NOTIFICATION_ID)
        intent.getStringExtra(PushContract.EXTRA_TITLE)?.trim()?.takeIf { it.isNotEmpty() }?.let {
            currentTitle = it
        }
        intent.getStringExtra(PushContract.EXTRA_BODY)?.trim()?.takeIf { it.isNotEmpty() }?.let {
            currentBody = it
        }
        currentSnoozeMinutes = intent.getIntExtra(PushContract.EXTRA_SNOOZE_MINUTES, 5).coerceIn(3, 30)
        val forceLaunchUi = intent.getBooleanExtra(EXTRA_LAUNCH_UI, false)

        PushNotifications.ensureChannels(this)
        acquireWakeLock()

        val notification = buildRingingNotification()
        runCatching {
            if (Build.VERSION.SDK_INT >= 34) {
                runCatching {
                    startForeground(
                        PushContract.WAKEUP_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK or
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                    )
                }.onFailure {
                    startForeground(
                        PushContract.WAKEUP_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                    )
                }
            } else {
                startForeground(PushContract.WAKEUP_NOTIFICATION_ID, notification)
            }
        }.onFailure { Log.w(TAG, "startForeground failed: ${it.javaClass.simpleName}") }

        startAlarmSoundAndVibration()
        launchFullScreenActivityIfAllowed(forceLaunchUi)

        mainHandler.removeCallbacks(autoTimeoutRunnable)
        mainHandler.postDelayed(autoTimeoutRunnable, AUTO_STOP_TIMEOUT_MS)
        return START_NOT_STICKY
    }

    private val autoTimeoutRunnable = Runnable {
        val missedTitle = "未关闭的课表闹钟 · $currentTitle"
        val missedBody = currentBody
        stopEverythingAndFinish()
        postMissedNotification(applicationContext, missedTitle, missedBody)
    }

    private fun buildRingingNotification(): Notification {
        val fullScreenPi = PendingIntent.getActivity(
            this,
            PushContract.WAKEUP_NOTIFICATION_ID,
            buildActivityIntent(),
            PushAlarms.UPDATE_FLAGS,
        )
        val dismissPi = PendingIntent.getService(
            this,
            PushContract.WAKEUP_NOTIFICATION_ID + 10,
            Intent(this, CourseAlarmService::class.java).setAction(ACTION_DISMISS),
            PushAlarms.UPDATE_FLAGS,
        )
        val snoozePi = PendingIntent.getService(
            this,
            PushContract.WAKEUP_NOTIFICATION_ID + 11,
            Intent(this, CourseAlarmService::class.java).setAction(ACTION_SNOOZE),
            PushAlarms.UPDATE_FLAGS,
        )

        val builder = NotificationCompat.Builder(this, PushContract.CHANNEL_WAKEUP_ALARM)
            .setSmallIcon(R.drawable.ic_stat_kexiaomiao)
            .setLargeIcon(BitmapFactory.decodeResource(resources, R.mipmap.ic_launcher))
            .setColor(0xFF007AFF.toInt())
            .setContentTitle(currentTitle)
            .setContentText(currentBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(currentBody))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setContentIntent(fullScreenPi)
            .addAction(0, "关闭闹钟", dismissPi)
            .addAction(0, "再睡 $currentSnoozeMinutes 分钟", snoozePi)

        runCatching { builder.setFullScreenIntent(fullScreenPi, true) }
        return builder.build()
    }

    private fun buildActivityIntent(): Intent = Intent(this, CourseAlarmActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra(PushContract.EXTRA_ID, currentAlarmId)
        putExtra(PushContract.EXTRA_TITLE, currentTitle)
        putExtra(PushContract.EXTRA_BODY, currentBody)
        putExtra(PushContract.EXTRA_SNOOZE_MINUTES, currentSnoozeMinutes)
        putExtra(EXTRA_AUDIO_SOURCE_LABEL, activeAudioSourceLabel)
    }

    private fun launchFullScreenActivityIfAllowed(forceLaunchUi: Boolean) {
        runCatching {
            val pm = getSystemService(PowerManager::class.java)
            val screenInteractive = pm?.isInteractive == true
            val canOverlay = Settings.canDrawOverlays(this)
            if (forceLaunchUi || !screenInteractive || canOverlay) {
                startActivity(buildActivityIntent())
            }
        }.onFailure { Log.w(TAG, "direct launch CourseAlarmActivity skipped: ${it.javaClass.simpleName}") }
    }

    private fun buildAlarmAudioAttributes(): AudioAttributes =
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

    private fun requestAlarmAudioFocus(attrs: AudioAttributes) {
        val am = getSystemService(AudioManager::class.java) ?: return
        audioManager = am
        runCatching {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(false)
                .build()
            focusRequest = req
            am.requestAudioFocus(req)
        }.onFailure { Log.w(TAG, "requestAudioFocus failed: ${it.javaClass.simpleName}") }
    }

    private fun collectSystemAlarmUris(): List<Uri> {
        val uris = LinkedHashSet<Uri>()
        fun addIfUsable(uri: Uri?) {
            if (uri == null) return
            val s = uri.toString()
            if (s.isBlank() || s.contains("silent", ignoreCase = true)) return
            uris.add(uri)
        }
        runCatching { addIfUsable(RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)) }
        runCatching { addIfUsable(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)) }
        runCatching { addIfUsable(RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_RINGTONE)) }
        runCatching { addIfUsable(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)) }
        runCatching {
            val mgr = RingtoneManager(this).apply { setType(RingtoneManager.TYPE_ALARM) }
            mgr.cursor?.use { cursor ->
                if (cursor.moveToFirst()) {
                    addIfUsable(mgr.getRingtoneUri(0))
                }
            }
        }
        runCatching { addIfUsable(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)) }
        return uris.toList()
    }

    private fun tryPlayWithMediaPlayer(uris: List<Uri>, attrs: AudioAttributes): Boolean {
        for (uri in uris) {
            val player = MediaPlayer()
            val started = runCatching {
                player.setAudioAttributes(attrs)
                player.setDataSource(this@CourseAlarmService, uri)
                player.isLooping = true
                player.setVolume(INITIAL_RAMP_VOLUME, INITIAL_RAMP_VOLUME)
                player.setOnErrorListener { _, what, extra ->
                    Log.w(TAG, "MediaPlayer runtime error ($what/$extra), falling back to built-in chime")
                    mainHandler.post {
                        if (ringing) {
                            releaseMediaPlayerOnly()
                            startBuiltInAudioTrack(attrs)
                        }
                    }
                    true
                }
                player.prepare()
                player.start()
                true
            }.getOrElse { err ->
                Log.w(TAG, "MediaPlayer failed: ${err.javaClass.simpleName}")
                runCatching { player.release() }
                false
            }
            if (started) {
                mediaPlayer = player
                activeAudioSourceLabel = "系统闹钟铃声（USAGE_ALARM）"
                rampStep = 0
                mainHandler.postDelayed(volumeRampRunnable, RAMP_STEP_MS)
                return true
            }
        }
        return false
    }

    private fun tryPlayWithRingtone(uris: List<Uri>, attrs: AudioAttributes): Boolean {
        for (uri in uris) {
            val played = runCatching {
                val rt = RingtoneManager.getRingtone(this, uri) ?: return@runCatching false
                rt.audioAttributes = attrs
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    rt.isLooping = true
                    rt.volume = 0.85f
                }
                rt.play()
                fallbackRingtone = rt
                true
            }.getOrElse { err ->
                Log.w(TAG, "Ringtone fallback failed: ${err.javaClass.simpleName}")
                false
            }
            if (played) {
                activeAudioSourceLabel = "系统铃声通道（USAGE_ALARM）"
                return true
            }
        }
        return false
    }

    private fun startBuiltInAudioTrack(attrs: AudioAttributes): Boolean {
        releaseSynthTrackOnly()
        return runCatching {
            val pcm = AlarmToneSynthesizer.synthesizeAlarmPcm(AlarmToneSynthesizer.SAMPLE_RATE)
            val byteSize = pcm.size * 2
            val format = AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(AlarmToneSynthesizer.SAMPLE_RATE)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build()
            val track = AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(format)
                .setBufferSizeInBytes(byteSize)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            val written = track.write(pcm, 0, pcm.size)
            if (written <= 0) {
                track.release()
                return@runCatching false
            }
            track.setLoopPoints(0, pcm.size, -1)
            track.setVolume(INITIAL_RAMP_VOLUME)
            track.play()
            synthTrack = track
            activeAudioSourceLabel = "科小喵内置清脆铃声（USAGE_ALARM）"
            rampStep = 0
            mainHandler.postDelayed(volumeRampRunnable, RAMP_STEP_MS)
            true
        }.getOrElse { err ->
            Log.e(TAG, "Built-in AudioTrack chime failed: ${err.javaClass.simpleName}")
            false
        }
    }

    private fun startAlarmSoundAndVibration() {
        stopAudioAndVibration()
        val attrs = buildAlarmAudioAttributes()
        requestAlarmAudioFocus(attrs)

        val prefs = getSharedPreferences(CourseAlarmScheduler.PREFS_NAME, Context.MODE_PRIVATE)
        val toneMode = prefs.getInt(CourseAlarmScheduler.KEY_TONE_MODE, 0)

        val soundStarted = if (toneMode == 1) {
            startBuiltInAudioTrack(attrs) || tryPlayWithMediaPlayer(collectSystemAlarmUris(), attrs)
        } else {
            val uris = collectSystemAlarmUris()
            tryPlayWithMediaPlayer(uris, attrs) ||
                tryPlayWithRingtone(uris, attrs) ||
                startBuiltInAudioTrack(attrs)
        }
        if (!soundStarted) {
            activeAudioSourceLabel = "震动提醒（音频设备被系统占用）"
            Log.w(TAG, "All alarm audio tiers failed to start")
        }

        runCatching {
            val pattern = longArrayOf(0L, 500L, 350L, 500L, 700L)
            vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Vibrator::class.java)
            }
            if (vibrator?.hasVibrator() == true) {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0), attrs)
            }
        }.onFailure { Log.w(TAG, "alarm vibration failed: ${it.javaClass.simpleName}") }
    }

    private val volumeRampRunnable = object : Runnable {
        override fun run() {
            val mp = mediaPlayer
            val track = synthTrack
            if (mp == null && track == null) return
            runCatching {
                rampStep++
                val t = (rampStep / RAMP_STEPS.toFloat()).coerceAtMost(1f)
                val vol = INITIAL_RAMP_VOLUME + (1f - INITIAL_RAMP_VOLUME) * t
                if (mp != null && mp.isPlaying) {
                    mp.setVolume(vol, vol)
                }
                if (track != null && track.playState == AudioTrack.PLAYSTATE_PLAYING) {
                    track.setVolume(vol)
                }
                if (rampStep < RAMP_STEPS) {
                    mainHandler.postDelayed(this, RAMP_STEP_MS)
                }
            }
        }
    }

    private fun scheduleSnooze() {
        runCatching {
            val am = getSystemService(AlarmManager::class.java)
            if (am != null) {
                val triggerAt = System.currentTimeMillis() + currentSnoozeMinutes * 60_000L
                val fireIntent = Intent(this, CourseAlarmReceiver::class.java).apply {
                    action = PushContract.ACTION_COURSE_ALARM_FIRE
                    putExtra(PushContract.EXTRA_ID, PushContract.WAKEUP_NOTIFICATION_ID)
                    putExtra(PushContract.EXTRA_TITLE, currentTitle)
                    putExtra(PushContract.EXTRA_BODY, currentBody)
                    putExtra(PushContract.EXTRA_SNOOZE_MINUTES, currentSnoozeMinutes)
                }
                val pi = PendingIntent.getBroadcast(
                    this,
                    PushContract.WAKEUP_NOTIFICATION_ID,
                    fireIntent,
                    PushAlarms.UPDATE_FLAGS,
                )
                val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
                if (canExact) {
                    val show = PushNotifications.launchPendingIntent(this, PushContract.ALARM_CLOCK_SHOW_REQ, "schedule")
                    am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAt, show), pi)
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
                }
            }
            mainHandler.post {
                Toast.makeText(
                    applicationContext,
                    "科小喵闹钟将在 $currentSnoozeMinutes 分钟后再响",
                    Toast.LENGTH_SHORT,
                ).show()
            }
        }.onFailure { Log.w(TAG, "scheduleSnooze failed: ${it.javaClass.simpleName}") }
    }

    private fun releaseMediaPlayerOnly() {
        mediaPlayer?.let { mp ->
            runCatching { if (mp.isPlaying) mp.stop() }
            runCatching { mp.release() }
        }
        mediaPlayer = null
    }

    private fun releaseSynthTrackOnly() {
        synthTrack?.let { tr ->
            runCatching { if (tr.playState == AudioTrack.PLAYSTATE_PLAYING) tr.stop() }
            runCatching { tr.release() }
        }
        synthTrack = null
    }

    private fun stopAudioAndVibration() {
        mainHandler.removeCallbacks(volumeRampRunnable)
        releaseMediaPlayerOnly()
        fallbackRingtone?.let { rt ->
            runCatching { if (rt.isPlaying) rt.stop() }
        }
        fallbackRingtone = null
        releaseSynthTrackOnly()
        audioManager?.let { am ->
            focusRequest?.let { req -> runCatching { am.abandonAudioFocusRequest(req) } }
        }
        focusRequest = null
        vibrator?.let { v -> runCatching { v.cancel() } }
        vibrator = null
    }

    private fun acquireWakeLock() {
        runCatching {
            if (wakeLock?.isHeld == true) return
            val pm = applicationContext.getSystemService(PowerManager::class.java)
            wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Kexiaomiao:CourseAlarmRing")?.apply {
                setReferenceCounted(false)
                acquire(AUTO_STOP_TIMEOUT_MS + 15_000L)
            }
        }
    }

    private fun releaseWakeLock() {
        runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
        wakeLock = null
    }

    private fun stopEverythingAndFinish() {
        ringing = false
        mainHandler.removeCallbacksAndMessages(null)
        stopAudioAndVibration()
        closeActiveActivity()
        releaseWakeLock()
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        runCatching { NotificationManagerCompat.from(this).cancel(PushContract.WAKEUP_NOTIFICATION_ID) }
        stopSelf()
    }

    override fun onDestroy() {
        ringing = false
        mainHandler.removeCallbacksAndMessages(null)
        stopAudioAndVibration()
        releaseWakeLock()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "CourseAlarmService"
        const val ACTION_START_RING = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_RING"
        const val ACTION_DISMISS = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_DISMISS"
        const val ACTION_SNOOZE = "cn.edu.haust.campusassistant.ACTION_COURSE_ALARM_SNOOZE"
        const val EXTRA_LAUNCH_UI = "kxm_alarm_launch_ui"
        const val EXTRA_AUDIO_SOURCE_LABEL = "kxm_alarm_audio_source"

        private const val AUTO_STOP_TIMEOUT_MS = 120_000L
        private const val INITIAL_RAMP_VOLUME = 0.62f
        private const val RAMP_STEP_MS = 500L
        private const val RAMP_STEPS = 8

        @Volatile
        private var activeActivityRef = WeakReference<CourseAlarmActivity>(null)

        @Volatile
        private var ringing = false

        @Volatile
        var activeAudioSourceLabel: String = "闹钟通道响铃中"
            private set

        fun registerActiveActivity(activity: CourseAlarmActivity) {
            activeActivityRef = WeakReference(activity)
        }

        fun unregisterActiveActivity(activity: CourseAlarmActivity) {
            if (activeActivityRef.get() === activity) {
                activeActivityRef.clear()
            }
        }

        fun startRinging(
            context: Context,
            alarmId: Int,
            title: String,
            body: String,
            snoozeMinutes: Int,
            launchUiDirectly: Boolean = false,
        ) {
            val intent = Intent(context, CourseAlarmService::class.java).apply {
                action = ACTION_START_RING
                putExtra(PushContract.EXTRA_ID, alarmId)
                putExtra(PushContract.EXTRA_TITLE, title)
                putExtra(PushContract.EXTRA_BODY, body)
                putExtra(PushContract.EXTRA_SNOOZE_MINUTES, snoozeMinutes.coerceIn(3, 30))
                putExtra(EXTRA_LAUNCH_UI, launchUiDirectly)
            }
            runCatching {
                ContextCompat.startForegroundService(context, intent)
            }.onFailure {
                Log.w(TAG, "startForegroundService failed: ${it.javaClass.simpleName}")
                postMissedNotification(context, title.ifBlank { "科小喵课表闹钟" }, body)
            }
        }

        fun dismiss(context: Context) {
            if (!ringing && activeActivityRef.get() == null) {
                runCatching { NotificationManagerCompat.from(context).cancel(PushContract.WAKEUP_NOTIFICATION_ID) }
                return
            }
            runCatching {
                context.startService(Intent(context, CourseAlarmService::class.java).setAction(ACTION_DISMISS))
            }.onFailure {
                ringing = false
                closeActiveActivity()
                runCatching { NotificationManagerCompat.from(context).cancel(PushContract.WAKEUP_NOTIFICATION_ID) }
            }
        }

        fun snooze(context: Context) {
            runCatching {
                context.startService(Intent(context, CourseAlarmService::class.java).setAction(ACTION_SNOOZE))
            }.onFailure { closeActiveActivity() }
        }

        private fun closeActiveActivity() {
            val act = activeActivityRef.get()
            if (act != null && !act.isFinishing) {
                act.runOnUiThread { act.finishSafely() }
            }
        }

        private fun postMissedNotification(context: Context, title: String, body: String) {
            PushNotifications.ensureChannels(context)
            val notif = NotificationCompat.Builder(context, PushContract.CHANNEL_COURSE)
                .setSmallIcon(R.drawable.ic_stat_kexiaomiao)
                .setLargeIcon(BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher))
                .setColor(0xFF5560F5.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(PushNotifications.launchPendingIntent(context, PushContract.WAKEUP_NOTIFICATION_ID + 1, "schedule"))
                .build()
            runCatching {
                NotificationManagerCompat.from(context).notify(PushContract.WAKEUP_NOTIFICATION_ID + 1, notif)
            }
        }
    }
}
