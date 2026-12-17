package com.offgrid.enforcement

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Full-screen block screen shown over an app the active mode does not allow. */
class BlockActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val mode = intent.getStringExtra(EXTRA_MODE_NAME).orEmpty().ifBlank { "Focus" }
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#0B0D12"))
      setPadding(64, 64, 64, 64)
    }
    root.addView(TextView(this).apply {
      text = "$mode is on"
      textSize = 26f
      setTextColor(Color.WHITE)
      gravity = Gravity.CENTER
    })
    root.addView(TextView(this).apply {
      text = "This app is paused until your focus session ends."
      textSize = 16f
      setTextColor(Color.parseColor("#A0A7B4"))
      gravity = Gravity.CENTER
      setPadding(0, 24, 0, 48)
    })
    root.addView(Button(this).apply {
      text = "Go to home screen"
      setOnClickListener { goHome() }
    })
    setContentView(root)
  }

  @Deprecated("Back returns home instead of to the blocked app")
  override fun onBackPressed() = goHome()

  private fun goHome() {
    startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    finish()
  }

  companion object {
    const val EXTRA_MODE_NAME = "modeName"
    const val EXTRA_PACKAGE = "package"
  }
}
