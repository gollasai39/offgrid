package com.offgrid.enforcement

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import org.json.JSONObject

/**
 * Foreground service that enforces the active plan.
 *
 * How it works: every 500 ms it reads recent UsageEvents to find the app in
 * the foreground. If that app is not allowed by the plan, it opens
 * BlockActivity on top of it. This is detection-and-cover, the approach
 * available to Play-distributed apps without AccessibilityService or
 * device-owner privileges. It is not OS-level app suspension: a blocked app
 * can be visible for a fraction of a second before the block screen appears,
 * and the user can stop enforcement by revoking Usage access or overlay
 * permission (the app detects this and reports it as a permission-health
 * problem).
 */
class BlockerService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private lateinit var store: RestrictionStore
  private var lastForeground: String? = null

  private val tick = object : Runnable {
    override fun run() {
      enforceOnce()
      handler.postDelayed(this, POLL_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    store = RestrictionStore(this)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val plan = store.activePlan ?: run {
      stopSelf()
      return START_NOT_STICKY
    }
    startInForeground(plan)
    handler.removeCallbacks(tick)
    handler.post(tick)
    // Restart after process death while a session is active.
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(tick)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun enforceOnce() {
    val plan = store.activePlan ?: run {
      stopSelf()
      return
    }
    // Scheduled sessions end natively at their planned time even if JS is not running.
    val plannedEnd = plan.optString("plannedEndAt").takeIf { it.isNotBlank() && it != "null" }
    if (plannedEnd != null && runCatching { java.time.Instant.parse(plannedEnd).toEpochMilli() }.getOrDefault(Long.MAX_VALUE) <= System.currentTimeMillis()) {
      store.activePlan = null
      stopSelf()
      return
    }
    val fg = currentForegroundPackage() ?: return
    lastForeground = fg
    if (shouldBlock(plan, fg)) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) return
      startActivity(
        Intent(this, BlockActivity::class.java)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
          .putExtra(BlockActivity.EXTRA_MODE_NAME, plan.optString("modeName"))
          .putExtra(BlockActivity.EXTRA_PACKAGE, fg),
      )
    }
  }

  private fun shouldBlock(plan: JSONObject, pkg: String): Boolean {
    if (pkg == packageName) return false
    if (store.essentialPackages(plan).contains(pkg)) return false
    if (isDefaultLauncherOrSystemUi(pkg)) return false
    val listed = store.blockedPackages(plan).contains(pkg)
    return if (plan.optString("modeType") == "ALLOW") !listed else listed
  }

  private fun isDefaultLauncherOrSystemUi(pkg: String): Boolean {
    if (pkg == "com.android.systemui") return true
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    val launcher = packageManager.resolveActivity(home, 0)?.activityInfo?.packageName
    return pkg == launcher
  }

  private fun currentForegroundPackage(): String? {
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val end = System.currentTimeMillis()
    val events = usm.queryEvents(end - 10_000, end)
    val e = UsageEvents.Event()
    var latest: String? = lastForeground
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      if (e.eventType == UsageEvents.Event.ACTIVITY_RESUMED) latest = e.packageName
    }
    return latest
  }

  private fun startInForeground(plan: JSONObject) {
    val nm = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Focus session", NotificationManager.IMPORTANCE_LOW))
    }
    val since = store.activeSince.takeIf { it > 0 } ?: System.currentTimeMillis()
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val pending = launch?.let {
      android.app.PendingIntent.getActivity(this, 0, it, android.app.PendingIntent.FLAG_IMMUTABLE)
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    val notification = builder
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setContentTitle("${plan.optString("modeName", "Focus")} is on")
      .setContentText("OFFGRID is keeping distractions away.")
      .setUsesChronometer(true)
      .setWhen(since)
      .setOngoing(true)
      .setContentIntent(pending)
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  companion object {
    private const val CHANNEL = "offgrid_focus"
    private const val NOTIFICATION_ID = 4041
    private const val POLL_MS = 500L

    fun start(context: Context) {
      val intent = Intent(context, BlockerService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, BlockerService::class.java))
    }
  }
}
