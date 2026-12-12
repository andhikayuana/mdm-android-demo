package com.example.mdmpoc

import com.example.mdmpoc.data.Policy
import com.example.mdmpoc.policy.describePolicy
import org.junit.Assert.assertEquals
import org.junit.Test

class PolicySummaryTest {
    @Test
    fun `describes policy flags and kiosk package`() {
        val summary = describePolicy(
            Policy(
                cameraDisabled = true,
                disallowUnknownSources = true,
                disallowFactoryReset = true,
                kioskPackage = "com.example.kiosk",
                minSecurityPatch = "2026-05-01",
            )
        )
        assertEquals(
            "camera off · unknown sources blocked · factory reset blocked · kiosk com.example.kiosk · min patch 2026-05-01",
            summary,
        )
    }
}
