package com.example.mdmpoc.sync

import android.content.Context
import android.util.Log
import com.example.mdmpoc.data.AckRequest
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.data.SyncState
import com.example.mdmpoc.data.TelemetryRequest
import com.example.mdmpoc.network.ApiFactory
import com.example.mdmpoc.policy.ApplyResult
import com.example.mdmpoc.policy.ComplianceEvaluator
import com.example.mdmpoc.policy.PolicyApplier
import com.example.mdmpoc.telemetry.TelemetryCollector
import java.time.Instant

sealed interface SyncResult {
    data class Success(val state: SyncState, val messages: List<String>) : SyncResult
    data object NotEnrolled : SyncResult
    data class Error(val message: String) : SyncResult
}

class SyncEngine(
    private val context: Context,
    private val store: DeviceStore = DeviceStore(context),
    private val collector: TelemetryCollector = TelemetryCollector(context),
    private val applier: PolicyApplier = PolicyApplier(context),
    private val now: () -> String = { Instant.now().toString() },
) {
    suspend fun sync(): SyncResult {
        val serverUrl = store.serverUrl ?: return SyncResult.Error("server URL not configured")
        val deviceToken = store.deviceToken ?: return SyncResult.NotEnrolled
        val snapshot = collector.collect()

        return try {
            val api = ApiFactory.create(serverUrl, deviceToken)
            val sync = api.sync()
            val messages = mutableListOf<String>()
            var appliedVersion = store.appliedPolicyVersion
            var policyStatus = store.policyStatus

            if (sync.group.policyVersion != appliedVersion || policyStatus == "FAILED") {
                val applied = applier.applyPolicy(sync.group.policy)
                messages += applied.messages
                if (applied.success) {
                    appliedVersion = sync.group.policyVersion
                    policyStatus = "APPLIED"
                } else {
                    policyStatus = "FAILED"
                }
            } else if (appliedVersion == sync.group.policyVersion) {
                policyStatus = "APPLIED"
            }

            for (command in sync.commands) {
                val result: ApplyResult = when (command.type) {
                    "SYNC_POLICY" -> {
                        val applied = applier.applyPolicy(sync.group.policy)
                        if (applied.success) {
                            appliedVersion = sync.group.policyVersion
                            policyStatus = "APPLIED"
                        }
                        applied
                    }
                    else -> applier.executeCommand(command.type)
                }
                val ackStatus = if (result.success) "ACKED" else "FAILED"
                messages += "${command.type}: $ackStatus"
                runCatching {
                    api.ack(command.id, AckRequest(ackStatus, result.messages.joinToString("; ").take(500)))
                }
            }

            val compliance = runCatching {
                api.telemetry(
                    TelemetryRequest(
                        osVersion = snapshot.osVersion,
                        sdkInt = snapshot.sdkInt,
                        securityPatch = snapshot.securityPatch,
                        appliedPolicyVersion = appliedVersion,
                        policyStatus = policyStatus,
                    )
                ).complianceStatus
            }.getOrElse {
                ComplianceEvaluator.status(snapshot.securityPatch, sync.group.policy.minSecurityPatch)
            }

            val state = SyncReducer.reduce(
                previous = store.toSyncState(),
                groupName = sync.group.name,
                appliedPolicyVersion = appliedVersion,
                policyStatus = policyStatus,
                complianceStatus = compliance,
                osVersion = snapshot.osVersion,
                sdkInt = snapshot.sdkInt,
                securityPatch = snapshot.securityPatch,
                syncedAt = now(),
            )
            store.updateSyncState(state)
            Log.i(TAG, "sync complete: $state ($messages)")
            SyncResult.Success(state, messages)
        } catch (e: Exception) {
            Log.w(TAG, "sync failed", e)
            SyncResult.Error(e.message ?: e.javaClass.simpleName)
        }
    }

    private companion object {
        const val TAG = "MdmSync"
    }
}
