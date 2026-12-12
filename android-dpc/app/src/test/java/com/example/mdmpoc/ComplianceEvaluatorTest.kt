package com.example.mdmpoc

import com.example.mdmpoc.policy.ComplianceEvaluator
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ComplianceEvaluatorTest {
    @Test
    fun `patch equal to minimum is compliant`() {
        assertTrue(ComplianceEvaluator.isPatchCompliant("2026-01-01", "2026-01-01"))
    }

    @Test
    fun `newer patch is compliant`() {
        assertTrue(ComplianceEvaluator.isPatchCompliant("2026-05-05", "2026-01-01"))
    }

    @Test
    fun `older patch is not compliant`() {
        assertFalse(ComplianceEvaluator.isPatchCompliant("2025-12-31", "2026-01-01"))
    }

    @Test
    fun `missing patch is not compliant`() {
        assertFalse(ComplianceEvaluator.isPatchCompliant("", "2026-01-01"))
        assertFalse(ComplianceEvaluator.isPatchCompliant(null, "2026-01-01"))
    }

    @Test
    fun `status maps compliance to labels`() {
        assertTrue(ComplianceEvaluator.status("2026-02-01", "2026-01-01") == "COMPLIANT")
        assertTrue(ComplianceEvaluator.status("2025-01-01", "2026-01-01") == "NON_COMPLIANT")
    }
}
