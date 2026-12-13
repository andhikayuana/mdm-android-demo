package com.example.mdmpoc.admin

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PersistableBundle
import com.example.mdmpoc.sync.MdmSyncWorker
import com.example.mdmpoc.sync.ProvisioningEnrollWorker

class MyDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        MdmSyncWorker.schedulePeriodic(context)
    }

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        super.onProfileProvisioningComplete(context, intent)
        MdmSyncWorker.schedulePeriodic(context)
        val extras = provisioningExtras(intent) ?: return
        val serverUrl = extras.getString("server_url") ?: return
        val token = extras.getString("enroll_token") ?: return
        if (serverUrl.isNotBlank() && token.isNotBlank()) {
            ProvisioningEnrollWorker.enqueue(context, serverUrl, token)
        }
    }

    @Suppress("DEPRECATION")
    private fun provisioningExtras(intent: Intent): PersistableBundle? {
        val name = DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(name, PersistableBundle::class.java)
        } else {
            intent.getParcelableExtra(name)
        }
    }
}
