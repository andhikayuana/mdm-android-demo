package com.example.mdmpoc.policy

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.UserManager
import com.example.mdmpoc.admin.MyDeviceAdminReceiver
import com.example.mdmpoc.data.Policy

data class ApplyResult(
    val success: Boolean,
    val messages: List<String>,
)

class PolicyApplier(
    private val context: Context,
    private val dpm: DevicePolicyManager? = context.getSystemService(DevicePolicyManager::class.java),
    private val admin: ComponentName = ComponentName(context, MyDeviceAdminReceiver::class.java),
): PolicyExecutor {
    override fun isDeviceOwner(): Boolean = dpm?.isDeviceOwnerApp(context.packageName) == true

    override fun applyPolicy(policy: Policy): ApplyResult {
        val dpm = dpm ?: return ApplyResult(false, listOf("DevicePolicyManager unavailable"))
        if (!isDeviceOwner()) return ApplyResult(false, listOf("App is not Device Owner"))

        val messages = mutableListOf<String>()
        var success = true
        try {
            dpm.setCameraDisabled(admin, policy.cameraDisabled)
            messages += "camera_disabled=${policy.cameraDisabled}"

            setRestriction(
                dpm,
                UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
                policy.disallowUnknownSources,
                "disallow_unknown_sources",
                messages,
            )
            setRestriction(
                dpm,
                UserManager.DISALLOW_FACTORY_RESET,
                policy.disallowFactoryReset,
                "disallow_factory_reset",
                messages,
            )

            val kiosk = policy.kioskPackage
            if (kiosk != null) {
                dpm.setLockTaskPackages(admin, arrayOf(kiosk))
                messages += "kiosk_package=$kiosk"
            } else {
                dpm.setLockTaskPackages(admin, emptyArray())
                messages += "kiosk_package=cleared"
            }
        } catch (e: Exception) {
            success = false
            messages += "policy error: ${e.message}"
        }
        return ApplyResult(success, messages)
    }

    override fun executeCommand(type: String): ApplyResult {
        val dpm = dpm ?: return ApplyResult(false, listOf("DevicePolicyManager unavailable"))
        if (!isDeviceOwner()) return ApplyResult(false, listOf("App is not Device Owner"))
        return try {
            when (type) {
                "LOCK_NOW" -> {
                    dpm.lockNow()
                    ApplyResult(true, listOf("lockNow executed"))
                }
                "REBOOT" -> {
                    dpm.reboot(admin)
                    ApplyResult(true, listOf("reboot requested"))
                }
                "SYNC_POLICY" -> ApplyResult(true, listOf("sync handled by worker"))
                else -> ApplyResult(false, listOf("unsupported command: $type"))
            }
        } catch (e: Exception) {
            ApplyResult(false, listOf("command error: ${e.message}"))
        }
    }

    private fun setRestriction(
        dpm: DevicePolicyManager,
        key: String,
        enabled: Boolean,
        label: String,
        messages: MutableList<String>,
    ) {
        if (enabled) {
            dpm.addUserRestriction(admin, key)
        } else {
            dpm.clearUserRestriction(admin, key)
        }
        messages += "$label=$enabled"
    }
}
