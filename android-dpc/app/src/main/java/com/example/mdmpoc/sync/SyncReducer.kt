package com.example.mdmpoc.sync

import com.example.mdmpoc.data.SyncState

object SyncReducer {
    fun reduce(
        previous: SyncState,
        groupName: String,
        appliedPolicyVersion: Int,
        policyStatus: String,
        complianceStatus: String,
        osVersion: String,
        sdkInt: Int,
        securityPatch: String,
        policySummary: String,
        syncedAt: String,
    ): SyncState = previous.copy(
        groupName = groupName,
        appliedPolicyVersion = appliedPolicyVersion,
        policyStatus = policyStatus,
        complianceStatus = complianceStatus,
        osVersion = osVersion,
        sdkInt = sdkInt,
        securityPatch = securityPatch,
        policySummary = policySummary,
        lastSync = syncedAt,
    )
}
