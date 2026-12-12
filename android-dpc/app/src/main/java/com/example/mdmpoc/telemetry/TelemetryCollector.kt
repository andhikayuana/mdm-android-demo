package com.example.mdmpoc.telemetry

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.os.Build

data class TelemetrySnapshot(
    val manufacturer: String,
    val model: String,
    val osVersion: String,
    val sdkInt: Int,
    val securityPatch: String,
    val isDeviceOwner: Boolean,
)

class TelemetryCollector(private val context: Context) : TelemetrySource {
    override fun collect(): TelemetrySnapshot = TelemetrySnapshot(
        manufacturer = Build.MANUFACTURER,
        model = Build.MODEL,
        osVersion = Build.VERSION.RELEASE,
        sdkInt = Build.VERSION.SDK_INT,
        securityPatch = Build.VERSION.SECURITY_PATCH ?: "",
        isDeviceOwner = context.getSystemService(DevicePolicyManager::class.java)
            ?.isDeviceOwnerApp(context.packageName) == true,
    )
}
