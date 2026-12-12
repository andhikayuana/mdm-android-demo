package com.example.mdmpoc.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class Policy(
    @SerialName("camera_disabled") val cameraDisabled: Boolean = false,
    @SerialName("disallow_unknown_sources") val disallowUnknownSources: Boolean = true,
    @SerialName("disallow_factory_reset") val disallowFactoryReset: Boolean = false,
    @SerialName("kiosk_package") val kioskPackage: String? = null,
    @SerialName("min_security_patch") val minSecurityPatch: String = "2026-01-01",
)

@Serializable
data class Group(
    val id: String,
    val name: String,
    val policy: Policy,
    @SerialName("policy_version") val policyVersion: Int,
)

@Serializable
data class DeviceInfo(
    val id: String,
    @SerialName("device_uid") val deviceUid: String,
    @SerialName("group_id") val groupId: String,
    @SerialName("applied_policy_version") val appliedPolicyVersion: Int = 0,
    @SerialName("policy_status") val policyStatus: String = "PENDING",
    @SerialName("compliance_status") val complianceStatus: String = "NON_COMPLIANT",
    @SerialName("last_seen_at") val lastSeenAt: String? = null,
)

@Serializable
data class DeviceCommand(
    val id: String,
    val type: String,
    val status: String = "PENDING",
    @SerialName("result_message") val resultMessage: String? = null,
)

@Serializable
data class SyncResponse(
    val device: DeviceInfo,
    val group: Group,
    val commands: List<DeviceCommand> = emptyList(),
)

@Serializable
data class EnrollRequest(
    @SerialName("enroll_token") val enrollToken: String,
    @SerialName("device_uid") val deviceUid: String,
    val model: String,
    val manufacturer: String,
    @SerialName("os_version") val osVersion: String,
    @SerialName("sdk_int") val sdkInt: Int,
    @SerialName("security_patch") val securityPatch: String,
)

@Serializable
data class EnrollResponse(
    @SerialName("device_id") val deviceId: String,
    @SerialName("device_token") val deviceToken: String,
    @SerialName("group_id") val groupId: String,
    @SerialName("group_name") val groupName: String,
)

@Serializable
data class TelemetryRequest(
    @SerialName("os_version") val osVersion: String,
    @SerialName("sdk_int") val sdkInt: Int,
    @SerialName("security_patch") val securityPatch: String,
    @SerialName("applied_policy_version") val appliedPolicyVersion: Int,
    @SerialName("policy_status") val policyStatus: String,
)

@Serializable
data class TelemetryResponse(
    @SerialName("compliance_status") val complianceStatus: String,
    @SerialName("policy_version") val policyVersion: Int,
    val device: DeviceInfo,
)

@Serializable
data class AckRequest(
    val status: String,
    @SerialName("result_message") val resultMessage: String,
)

@Serializable
data class ApiError(val error: String? = null)
