package com.example.mdmpoc.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.util.UUID

class DeviceStore(context: Context) : SyncStore {
    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "mdm_secure_store",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    val deviceUid: String
        get() = prefs.getString(KEY_UID, null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString(KEY_UID, it).apply()
        }

    override val serverUrl: String?
        get() = prefs.getString(KEY_SERVER, null)

    override val deviceToken: String?
        get() = prefs.getString(KEY_TOKEN, null)

    val isEnrolled: Boolean
        get() = !deviceToken.isNullOrEmpty()

    val groupName: String
        get() = prefs.getString(KEY_GROUP, "") ?: ""

    override val appliedPolicyVersion: Int
        get() = prefs.getInt(KEY_VERSION, 0)

    override val policyStatus: String
        get() = prefs.getString(KEY_POLICY_STATUS, "PENDING") ?: "PENDING"

    fun saveEnrollment(serverUrl: String, deviceToken: String, groupName: String) {
        prefs.edit()
            .putString(KEY_SERVER, serverUrl.trim().trimEnd('/'))
            .putString(KEY_TOKEN, deviceToken)
            .putString(KEY_GROUP, groupName)
            .putInt(KEY_VERSION, 0)
            .putString(KEY_POLICY_STATUS, "PENDING")
            .apply()
    }

    override fun toSyncState(): SyncState = SyncState(
        groupName = groupName,
        appliedPolicyVersion = appliedPolicyVersion,
        policyStatus = policyStatus,
        complianceStatus = prefs.getString(KEY_COMPLIANCE, "NON_COMPLIANT") ?: "NON_COMPLIANT",
        osVersion = prefs.getString(KEY_OS, "") ?: "",
        sdkInt = prefs.getInt(KEY_SDK, 0),
        securityPatch = prefs.getString(KEY_PATCH, "") ?: "",
        policySummary = prefs.getString(KEY_POLICY_SUMMARY, "") ?: "",
        lastSync = prefs.getString(KEY_LAST_SYNC, null),
    )

    override fun updateSyncState(state: SyncState) {
        prefs.edit()
            .putString(KEY_GROUP, state.groupName)
            .putInt(KEY_VERSION, state.appliedPolicyVersion)
            .putString(KEY_POLICY_STATUS, state.policyStatus)
            .putString(KEY_COMPLIANCE, state.complianceStatus)
            .putString(KEY_OS, state.osVersion)
            .putInt(KEY_SDK, state.sdkInt)
            .putString(KEY_PATCH, state.securityPatch)
            .putString(KEY_POLICY_SUMMARY, state.policySummary)
            .putString(KEY_LAST_SYNC, state.lastSync)
            .apply()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    private companion object {
        const val KEY_UID = "device_uid"
        const val KEY_SERVER = "server_url"
        const val KEY_TOKEN = "device_token"
        const val KEY_GROUP = "group_name"
        const val KEY_VERSION = "applied_policy_version"
        const val KEY_POLICY_STATUS = "policy_status"
        const val KEY_COMPLIANCE = "compliance_status"
        const val KEY_OS = "os_version"
        const val KEY_SDK = "sdk_int"
        const val KEY_PATCH = "security_patch"
        const val KEY_POLICY_SUMMARY = "policy_summary"
        const val KEY_LAST_SYNC = "last_sync"
    }
}
