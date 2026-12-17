package com.offgrid.enforcement

import android.app.AlarmManager
import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Base64
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * JS bridge for the Android enforcement engine. Plans and results cross the
 * bridge as JSON strings to keep the contract identical to the TypeScript
 * RestrictionPlan type (src/core/enforcement/EnforcementEngine.ts).
 */
class OffgridEnforcementModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("OffgridEnforcement")

    AsyncFunction("listInstalledApps") {
      val pm = context.packageManager
      val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val apps = JSONArray()
      pm.queryIntentActivities(launcher, 0)
        .map { it.activityInfo.applicationInfo }
        .distinctBy { it.packageName }
        .filter { it.packageName != context.packageName }
        .forEach { info ->
          val category = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) info.category else -1
          apps.put(
            JSONObject()
              .put("packageName", info.packageName)
              .put("name", pm.getApplicationLabel(info).toString())
              .put("androidCategory", category)
              .put("iconUri", iconDataUri(pm, info.packageName)),
          )
        }
      apps.toString()
    }

    AsyncFunction("applyRestrictions") { planJson: String ->
      val plan = JSONObject(planJson)
      val missing = missingPermissions()
      if (missing.isNotEmpty()) {
        return@AsyncFunction JSONObject().put("ok", false).put("error", "Missing permissions: ${missing.joinToString()}").toString()
      }
      RestrictionStore(context).activePlan = plan
      BlockerService.start(context)
      JSONObject().put("ok", true).toString()
    }

    AsyncFunction("endRestrictions") { sessionId: String ->
      val store = RestrictionStore(context)
      val current = store.activePlan
      if (current == null || current.optString("sessionId") == sessionId || current.optString("sessionId").startsWith("native:")) {
        store.activePlan = null
        BlockerService.stop(context)
      }
      JSONObject().put("ok", true).toString()
    }

    AsyncFunction("getStatus") {
      val store = RestrictionStore(context)
      val plan = store.activePlan
      val problems = JSONArray()
      if (plan != null) missingPermissions().forEach { problems.put("$it was revoked; blocking is paused.") }
      JSONObject()
        .put("active", plan != null)
        .put("sessionId", plan?.optString("sessionId"))
        .put("since", if (plan != null) java.time.Instant.ofEpochMilli(store.activeSince).toString() else JSONObject.NULL)
        .put("isSimulated", false)
        .put("problems", problems)
        .toString()
    }

    AsyncFunction("checkPermissions") {
      JSONArray()
        .put(permission("ANDROID_USAGE_ACCESS", hasUsageAccess(), true, "Usage access", "Lets OFFGRID see which app is open so it can pause blocked apps."))
        .put(permission("ANDROID_OVERLAY", canOverlay(), true, "Display over other apps", "Lets OFFGRID show the block screen on top of a blocked app."))
        .put(permission("ANDROID_NOTIFICATIONS", NotificationManagerCompat.from(context).areNotificationsEnabled(), false, "Notifications", "Shows the running session and its timer."))
        .put(permission("ANDROID_EXACT_ALARM", canExactAlarm(), false, "Alarms and reminders", "Starts scheduled modes exactly on time. Without it, they may start up to a minute late."))
        .toString()
    }

    AsyncFunction("openPermissionSettings") { name: String ->
      val intent = when (name) {
        "ANDROID_USAGE_ACCESS" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        "ANDROID_OVERLAY" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
        "ANDROID_EXACT_ALARM" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")) else Intent(Settings.ACTION_SETTINGS)
        "ANDROID_NOTIFICATIONS" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    AsyncFunction("syncSchedule") { entriesJson: String ->
      ScheduleAlarms.sync(context, JSONArray(entriesJson))
    }

    AsyncFunction("drainNativeStarts") {
      RestrictionStore(context).drainNativeStarts().toString()
    }
  }

  private fun permission(name: String, granted: Boolean, required: Boolean, label: String, explanation: String) =
    JSONObject()
      .put("permissionName", name)
      .put("status", if (granted) "GRANTED" else "DENIED")
      .put("required", required)
      .put("label", label)
      .put("explanation", explanation)

  private fun missingPermissions(): List<String> = buildList {
    if (!hasUsageAccess()) add("Usage access")
    if (!canOverlay()) add("Display over other apps")
  }

  private fun hasUsageAccess(): Boolean {
    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun canOverlay() = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)

  private fun canExactAlarm() =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  private fun iconDataUri(pm: PackageManager, pkg: String): String? = runCatching {
    val drawable = pm.getApplicationIcon(pkg)
    val size = 96
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, size, size)
    drawable.draw(canvas)
    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.PNG, 90, out)
    "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }.getOrNull()
}
