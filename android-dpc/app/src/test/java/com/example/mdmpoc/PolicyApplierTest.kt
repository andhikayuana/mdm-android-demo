package com.example.mdmpoc

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.UserManager
import com.example.mdmpoc.admin.MyDeviceAdminReceiver
import com.example.mdmpoc.data.Policy
import com.example.mdmpoc.policy.PolicyApplier
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mockito.Mockito

class PolicyApplierTest {
    private val packageName = "com.example.mdmpoc"
    private val admin = ComponentName(packageName, MyDeviceAdminReceiver::class.java.name)

    private fun context(kioskInstalled: Boolean = true): Context {
        val context = Mockito.mock(Context::class.java)
        Mockito.doReturn(packageName).`when`(context).packageName
        val packageManager = Mockito.mock(PackageManager::class.java)
        if (kioskInstalled) {
            val launch = Mockito.mock(Intent::class.java)
            Mockito.doReturn(ComponentName("com.example.kiosk", "com.example.kiosk.KioskActivity"))
                .`when`(launch)
                .component
            Mockito.doReturn(launch)
                .`when`(packageManager)
                .getLaunchIntentForPackage("com.example.kiosk")
        }
        Mockito.doReturn(packageManager).`when`(context).packageManager
        return context
    }

    private fun deviceOwnerManager(): DevicePolicyManager {
        val dpm = Mockito.mock(DevicePolicyManager::class.java)
        Mockito.doReturn(true).`when`(dpm).isDeviceOwnerApp(packageName)
        return dpm
    }

    @Test
    fun `applies camera and restriction policies as device owner`() {
        val dpm = deviceOwnerManager()
        val applier = PolicyApplier(context(), dpm, admin)

        val result = applier.applyPolicy(
            Policy(
                cameraDisabled = true,
                disallowUnknownSources = true,
                disallowFactoryReset = true,
                kioskPackage = "com.example.kiosk",
            )
        )

        assertTrue(result.success)
        Mockito.verify(dpm).setCameraDisabled(admin, true)
        Mockito.verify(dpm).addUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES)
        Mockito.verify(dpm).addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET)
        Mockito.verify(dpm).setLockTaskPackages(admin, arrayOf("com.example.kiosk"))
        Mockito.verify(dpm).setStatusBarDisabled(admin, true)
        Mockito.verify(dpm).setKeyguardDisabled(admin, true)
        Mockito.verify(dpm).addPersistentPreferredActivity(
            Mockito.any(),
            Mockito.any(),
            Mockito.any(),
        )
    }

    @Test
    fun `clears restrictions and camera when policy disables them`() {
        val dpm = deviceOwnerManager()
        val applier = PolicyApplier(context(), dpm, admin)

        val result = applier.applyPolicy(
            Policy(
                cameraDisabled = false,
                disallowUnknownSources = false,
                disallowFactoryReset = false,
                kioskPackage = null,
            )
        )

        assertTrue(result.success)
        Mockito.verify(dpm).setCameraDisabled(admin, false)
        Mockito.verify(dpm).clearUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES)
        Mockito.verify(dpm).clearUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET)
        Mockito.verify(dpm).setLockTaskPackages(admin, emptyArray())
        Mockito.verify(dpm).setStatusBarDisabled(admin, false)
        Mockito.verify(dpm).setKeyguardDisabled(admin, false)
    }

    @Test
    fun `reports a missing kiosk package without enabling kiosk mode`() {
        val dpm = deviceOwnerManager()
        val applier = PolicyApplier(context(kioskInstalled = false), dpm, admin)

        val result = applier.applyPolicy(Policy(kioskPackage = "com.example.kiosk"))

        assertFalse(result.success)
        assertTrue(result.messages.any { it.contains("not installed") })
        Mockito.verify(dpm, Mockito.never()).addPersistentPreferredActivity(
            Mockito.any(),
            Mockito.any(),
            Mockito.any(),
        )
    }

    @Test
    fun `refuses privileged calls when not device owner`() {
        val context = context()
        val dpm = Mockito.mock(DevicePolicyManager::class.java)
        Mockito.doReturn(false).`when`(dpm).isDeviceOwnerApp(packageName)
        val applier = PolicyApplier(context, dpm, admin)

        val result = applier.applyPolicy(Policy(cameraDisabled = true))

        assertFalse(result.success)
        assertTrue(result.messages.first().contains("not Device Owner"))
        Mockito.verify(dpm, Mockito.never()).setCameraDisabled(Mockito.any(), Mockito.anyBoolean())
    }

    @Test
    fun `executes lock and reboot commands`() {
        val dpm = deviceOwnerManager()
        val applier = PolicyApplier(context(), dpm, admin)

        assertTrue(applier.executeCommand("LOCK_NOW").success)
        assertTrue(applier.executeCommand("REBOOT").success)
        Mockito.verify(dpm).lockNow()
        Mockito.verify(dpm).reboot(admin)
    }

    @Test
    fun `reports unsupported commands as failures`() {
        val applier = PolicyApplier(context(), deviceOwnerManager(), admin)
        val result = applier.executeCommand("WIPE_EVERYTHING")
        assertFalse(result.success)
    }
}
