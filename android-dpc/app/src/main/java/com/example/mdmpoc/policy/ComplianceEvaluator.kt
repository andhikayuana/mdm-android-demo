package com.example.mdmpoc.policy

object ComplianceEvaluator {
    fun isPatchCompliant(securityPatch: String?, minSecurityPatch: String?): Boolean {
        if (minSecurityPatch.isNullOrBlank()) return true
        if (securityPatch.isNullOrBlank()) return false
        val patch = securityPatch.trim().take(10)
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(patch)) return false
        return patch >= minSecurityPatch
    }

    fun status(securityPatch: String?, minSecurityPatch: String?): String =
        if (isPatchCompliant(securityPatch, minSecurityPatch)) "COMPLIANT" else "NON_COMPLIANT"
}
