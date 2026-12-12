package com.example.mdmpoc.admin

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import com.example.mdmpoc.sync.MdmSyncWorker

class MyDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        MdmSyncWorker.schedulePeriodic(context)
    }

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        super.onProfileProvisioningComplete(context, intent)
        MdmSyncWorker.schedulePeriodic(context)
    }
}
