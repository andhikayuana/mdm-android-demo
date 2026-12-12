package com.example.mdmpoc.data

data class SyncState(
    val groupName: String = "",
    val appliedPolicyVersion: Int = 0,
    val policyStatus: String = "PENDING",
    val complianceStatus: String = "NON_COMPLIANT",
    val osVersion: String = "",
    val sdkInt: Int = 0,
    val securityPatch: String = "",
    val policySummary: String = "",
    val lastSync: String? = null,
)
