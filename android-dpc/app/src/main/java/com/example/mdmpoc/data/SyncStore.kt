package com.example.mdmpoc.data

interface SyncStore {
    val serverUrl: String?
    val deviceToken: String?
    val appliedPolicyVersion: Int
    val policyStatus: String
    fun toSyncState(): SyncState
    fun updateSyncState(state: SyncState)
}
