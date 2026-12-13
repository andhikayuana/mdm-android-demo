package com.example.mdmpoc.policy

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.os.Build
import android.os.Bundle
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

            if (!applyKiosk(dpm, policy.kioskPackage, messages)) success = false
        } catch (e: Exception) {
            success = false
            messages += "policy error: ${e.message}"
        }
        return ApplyResult(success, messages)
    }

    private fun applyKiosk(
        dpm: DevicePolicyManager,
        kiosk: String?,
        messages: MutableList<String>,
    ): Boolean {
        val previous = runCatching { kioskPrefs().getString(KEY_KIOSK, null) }.getOrNull()
        if (kiosk == null) {
            if (!previous.isNullOrBlank()) {
                dpm.clearPackagePersistentPreferredActivities(admin, previous)
                setKioskRestrictions(dpm, previous, false)
                runCatching { context.packageManager?.clearPackagePreferredActivities(previous) }
                restoreHome(dpm, previous)
                runCatching {
                    context.sendBroadcast(Intent(ACTION_EXIT_KIOSK).setPackage(previous))
                }
            }
            runCatching { kioskPrefs().edit().remove(KEY_KIOSK).apply() }
            dpm.setLockTaskPackages(admin, emptyArray())
            setKioskWindow(dpm, false)
            messages += "kiosk_package=cleared"
            return true
        }

        val target = context.packageManager?.getLaunchIntentForPackage(kiosk)?.component
        if (target == null) {
            messages += "kiosk_package=$kiosk (not installed)"
            return false
        }

        if (!previous.isNullOrBlank() && previous != kiosk) {
            dpm.clearPackagePersistentPreferredActivities(admin, previous)
        }
        dpm.setLockTaskPackages(admin, arrayOf(kiosk))
        setKioskRestrictions(dpm, kiosk, true)
        setKioskWindow(dpm, true)
        dpm.addPersistentPreferredActivity(admin, homeFilter(), target)
        runCatching { kioskPrefs().edit().putString(KEY_KIOSK, kiosk).apply() }
        messages += "kiosk_package=$kiosk"
        return true
    }

    private fun setKioskWindow(dpm: DevicePolicyManager, enabled: Boolean) {
        dpm.setStatusBarDisabled(admin, enabled)
        dpm.setKeyguardDisabled(admin, enabled)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            dpm.setLockTaskFeatures(
                admin,
                if (enabled) DevicePolicyManager.LOCK_TASK_FEATURE_NONE else 0,
            )
        }
    }

    private fun restoreHome(dpm: DevicePolicyManager, excludedPackage: String) {
        val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val packageManager = context.packageManager ?: return
        val candidates = packageManager.queryIntentActivities(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
        val launcher = candidates.firstOrNull {
            it.activityInfo.packageName != excludedPackage
        }?.activityInfo ?: return
        runCatching { dpm.clearPackagePersistentPreferredActivities(admin, launcher.packageName) }
        dpm.addPersistentPreferredActivity(
            admin,
            homeFilter(),
            ComponentName(launcher.packageName, launcher.name),
        )
    }

    private fun setKioskRestrictions(dpm: DevicePolicyManager, packageName: String, enabled: Boolean) {
        dpm.setApplicationRestrictions(
            admin,
            packageName,
            Bundle().apply { putBoolean(KEY_KIOSK_ENABLED, enabled) },
        )
    }

    private fun homeFilter(): IntentFilter = IntentFilter(Intent.ACTION_MAIN).apply {
        addCategory(Intent.CATEGORY_HOME)
        addCategory(Intent.CATEGORY_DEFAULT)
    }

    private fun kioskPrefs() = context.getSharedPreferences("mdm_kiosk", Context.MODE_PRIVATE)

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

    private companion object {
        const val KEY_KIOSK = "kiosk_package"
        const val KEY_KIOSK_ENABLED = "kiosk_enabled"
        const val ACTION_EXIT_KIOSK = "com.example.mdmpoc.action.EXIT_KIOSK"
    }
}
