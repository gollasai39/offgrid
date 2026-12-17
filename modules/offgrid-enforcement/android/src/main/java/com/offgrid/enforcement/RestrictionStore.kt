package com.offgrid.enforcement

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists the active restriction plan and upcoming scheduled activations in
 * SharedPreferences, so the blocker service, alarm receiver and boot receiver
 * can work while the JavaScript runtime is not running.
 */
class RestrictionStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("offgrid_enforcement", Context.MODE_PRIVATE)

  var activePlan: JSONObject?
    get() = prefs.getString(KEY_PLAN, null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    set(value) {
      prefs.edit().apply {
        if (value == null) remove(KEY_PLAN) else putString(KEY_PLAN, value.toString())
        if (value == null) remove(KEY_SINCE) else putLong(KEY_SINCE, System.currentTimeMillis())
      }.apply()
    }

  val activeSince: Long
    get() = prefs.getLong(KEY_SINCE, 0L)

  var scheduled: JSONArray
    get() = prefs.getString(KEY_SCHEDULE, null)?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()
    set(value) = prefs.edit().putString(KEY_SCHEDULE, value.toString()).apply()

  /** Occurrences started natively while the app was closed; JS reconciles them on next launch. */
  fun recordNativeStart(occurrenceKey: String) {
    val list = JSONArray(prefs.getString(KEY_NATIVE_STARTS, "[]"))
    list.put(JSONObject().put("occurrenceKey", occurrenceKey).put("at", System.currentTimeMillis()))
    prefs.edit().putString(KEY_NATIVE_STARTS, list.toString()).apply()
  }

  fun drainNativeStarts(): JSONArray {
    val list = JSONArray(prefs.getString(KEY_NATIVE_STARTS, "[]"))
    prefs.edit().remove(KEY_NATIVE_STARTS).apply()
    return list
  }

  fun blockedPackages(plan: JSONObject): Set<String> {
    val apps = plan.optJSONArray("apps") ?: JSONArray()
    return (0 until apps.length()).mapNotNull { apps.optJSONObject(it)?.optString("packageName")?.takeIf(String::isNotBlank) }.toSet()
  }

  fun essentialPackages(plan: JSONObject): Set<String> {
    val list = plan.optJSONArray("essentialPackages") ?: JSONArray()
    return (0 until list.length()).map { list.getString(it) }.toSet()
  }

  companion object {
    private const val KEY_PLAN = "active_plan"
    private const val KEY_SINCE = "active_since"
    private const val KEY_SCHEDULE = "scheduled"
    private const val KEY_NATIVE_STARTS = "native_starts"
  }
}
