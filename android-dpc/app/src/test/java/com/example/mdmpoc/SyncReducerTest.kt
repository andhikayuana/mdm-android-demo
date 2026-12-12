package com.example.mdmpoc

import com.example.mdmpoc.data.SyncState
import com.example.mdmpoc.sync.SyncReducer
import org.junit.Assert.assertEquals
import org.junit.Test

class SyncReducerTest {
    @Test
    fun `applies telemetry and policy results to state`() {
        val previous = SyncState(groupName = "Old", appliedPolicyVersion = 1)
        val next = SyncReducer.reduce(
            previous = previous,
            groupName = "Default Group",
            appliedPolicyVersion = 2,
            policyStatus = "APPLIED",
            complianceStatus = "COMPLIANT",
            osVersion = "15",
            sdkInt = 35,
            securityPatch = "2026-06-01",
            policySummary = "camera off",
            syncedAt = "2026-12-12T00:00:00Z",
        )

        assertEquals("Default Group", next.groupName)
        assertEquals(2, next.appliedPolicyVersion)
        assertEquals("APPLIED", next.policyStatus)
        assertEquals("COMPLIANT", next.complianceStatus)
        assertEquals("15", next.osVersion)
        assertEquals(35, next.sdkInt)
        assertEquals("2026-06-01", next.securityPatch)
        assertEquals("camera off", next.policySummary)
        assertEquals("2026-12-12T00:00:00Z", next.lastSync)
    }

    @Test
    fun `keeps previous sync time when no new timestamp is given`() {
        val previous = SyncState(lastSync = "2026-01-01T00:00:00Z")
        val next = SyncReducer.reduce(
            previous = previous,
            groupName = "G",
            appliedPolicyVersion = 1,
            policyStatus = "PENDING",
            complianceStatus = "NON_COMPLIANT",
            osVersion = "14",
            sdkInt = 34,
            securityPatch = "",
            policySummary = "",
            syncedAt = "2026-01-02T00:00:00Z",
        )
        assertEquals("2026-01-02T00:00:00Z", next.lastSync)
    }
}
