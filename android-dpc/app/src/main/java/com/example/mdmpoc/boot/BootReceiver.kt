package com.example.mdmpoc.boot

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.push.PushSocketService
import com.example.mdmpoc.sync.MdmSyncWorker

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != "android.intent.action.QUICKBOOT_POWERON"
        ) return
        if (!DeviceStore(context).isEnrolled) return
        // ponytail: FGS-from-boot can be restricted on some OEMs; WorkManager sync is the fallback.
        runCatching {
            PushSocketService.start(context)
            MdmSyncWorker.syncNow(context)
        }
    }
}
