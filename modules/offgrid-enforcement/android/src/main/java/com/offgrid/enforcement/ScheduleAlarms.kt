package com.offgrid.enforcement

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Scheduled activation on Android with AlarmManager.
 * Exact alarms need the user-grantable SCHEDULE_EXACT_ALARM permission on
 * Android 12+; without it we use a 1-minute window alarm. Alarms are
 * re-registered after reboot by BootReceiver.
 */
object ScheduleAlarms {
  private const val ACTION = "com.offgrid.enforcement.SCHEDULE_FIRE"

  fun sync(context: Context, entries: JSONArray) {
    val store = RestrictionStore(context)
    cancelAll(context, store.scheduled)
    store.scheduled = entries
    register(context, entries)
  }

  fun register(context: Context, entries: JSONArray) {
    val am = context.getSystemService(AlarmManager::class.java)
    val now = System.currentTimeMillis()
    for (i in 0 until entries.length()) {
      val e = entries.getJSONObject(i)
      val at = runCatching { Instant.parse(e.getString("startAt")).toEpochMilli() }.getOrNull() ?: continue
      if (at <= now) continue
      val pi = pendingIntent(context, e.getString("occurrenceKey"))
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
        am.setWindow(AlarmManager.RTC_WAKEUP, at, 60_000L, pi)
      } else {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      }
    }
  }

  private fun cancelAll(context: Context, entries: JSONArray) {
    val am = context.getSystemService(AlarmManager::class.java)
    for (i in 0 until entries.length()) {
      am.cancel(pendingIntent(context, entries.getJSONObject(i).getString("occurrenceKey")))
    }
  }

  private fun pendingIntent(context: Context, key: String): PendingIntent {
    val intent = Intent(context, ScheduleAlarmReceiver::class.java).setAction(ACTION).putExtra("occurrenceKey", key)
    return PendingIntent.getBroadcast(context, key.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun entryFor(context: Context, key: String): JSONObject? {
    val list = RestrictionStore(context).scheduled
    return (0 until list.length()).map { list.getJSONObject(it) }.firstOrNull { it.optString("occurrenceKey") == key }
  }
}

/** Starts a scheduled mode natively, even when the app is closed. */
class ScheduleAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val key = intent.getStringExtra("occurrenceKey") ?: return
    val store = RestrictionStore(context)
    if (store.activePlan != null) return // another session is running; JS records the skip
    val entry = ScheduleAlarms.entryFor(context, key) ?: return
    val plan = JSONObject(entry.getJSONObject("plan").toString())
      .put("sessionId", "native:$key")
      .put("occurrenceKey", key)
      .put("startedAt", Instant.now().toString())
      .put("plannedEndAt", entry.opt("endAt"))
    store.activePlan = plan
    store.recordNativeStart(key)
    BlockerService.start(context)
  }
}

/** Restores enforcement and alarms after a reboot or app update. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val store = RestrictionStore(context)
    ScheduleAlarms.register(context, store.scheduled)
    if (store.activePlan != null) BlockerService.start(context)
  }
}
