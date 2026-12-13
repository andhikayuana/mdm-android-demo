package com.example.kioskdemo

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class ExitReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        context.startActivity(
            Intent(context, KioskActivity::class.java)
                .putExtra(KioskActivity.EXTRA_EXIT, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
    }

    private companion object {
        const val ACTION = "com.example.mdmpoc.action.EXIT_KIOSK"
    }
}
