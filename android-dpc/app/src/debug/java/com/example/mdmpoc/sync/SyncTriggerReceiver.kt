package com.example.mdmpoc.sync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class SyncTriggerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION) MdmSyncWorker.syncNow(context)
    }

    companion object {
        const val ACTION = "com.example.mdmpoc.action.SYNC_NOW"
    }
}
