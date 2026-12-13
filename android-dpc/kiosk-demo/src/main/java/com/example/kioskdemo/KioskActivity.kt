package com.example.kioskdemo

import android.app.Activity
import android.content.Intent
import android.content.RestrictionsManager
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

class KioskActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent?.getBooleanExtra(EXTRA_EXIT, false) == true) {
            exitKiosk()
            return
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val title = TextView(this).apply {
            text = "Kiosk mode"
            textSize = 30f
            setTextColor(Color.WHITE)
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        val body = TextView(this).apply {
            text = "Managed by MDM.\nPress Home to return to this app."
            textSize = 16f
            setTextColor(Color.parseColor("#B0BEC5"))
            gravity = Gravity.CENTER
        }
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#07111F"))
            setPadding(48, 48, 48, 48)
            addView(title)
            addView(body)
        }
        setContentView(layout)
        applyImmersiveMode()
    }

    private fun applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.hide(android.view.WindowInsets.Type.systemBars())
                it.systemBarsBehavior =
                    android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                )
        }

    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_EXIT, false)) exitKiosk()
    }

    private fun exitKiosk() {
        runCatching { stopLockTask() }
        finishAndRemoveTask()
    }

    override fun onResume() {
        super.onResume()
        if (!kioskEnabled()) {
            finish()
            return
        }
        runCatching { startLockTask() }
    }

    private fun kioskEnabled(): Boolean = runCatching {
        getSystemService(RestrictionsManager::class.java)
            ?.applicationRestrictions
            ?.getBoolean("kiosk_enabled") == true
    }.getOrDefault(false)

    companion object {
        const val EXTRA_EXIT = "exit"
    }
}
