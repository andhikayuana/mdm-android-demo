package com.example.mdmpoc.policy

import com.example.mdmpoc.data.Policy

fun describePolicy(policy: Policy): String = buildString {
    append("camera ").append(if (policy.cameraDisabled) "off" else "on")
    append(" · unknown sources ").append(if (policy.disallowUnknownSources) "blocked" else "allowed")
    append(" · factory reset ").append(if (policy.disallowFactoryReset) "blocked" else "allowed")
    append(" · kiosk ").append(policy.kioskPackage ?: "off")
    append(" · min patch ").append(policy.minSecurityPatch)
}
