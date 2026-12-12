package com.example.mdmpoc.sync

import android.content.Context
import android.util.Log
import com.example.mdmpoc.data.AckRequest
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.data.SyncState
import com.example.mdmpoc.data.SyncStore
import com.example.mdmpoc.data.TelemetryRequest
import com.example.mdmpoc.network.ApiFactory
import com.example.mdmpoc.network.MdmApi
import com.example.mdmpoc.network.readableMessage
import com.example.mdmpoc.policy.ApplyResult
import com.example.mdmpoc.policy.ComplianceEvaluator
import com.example.mdmpoc.policy.PolicyApplier
import com.example.mdmpoc.policy.PolicyExecutor
import com.example.mdmpoc.policy.describePolicy
import com.example.mdmpoc.telemetry.TelemetryCollector
import com.example.mdmpoc.telemetry.TelemetrySource
import java.time.Instant
import retrofit2.HttpException

sealed interface SyncResult {
    data class Success(val state: SyncState, val messages: List<String>) : SyncResult
    data object NotEnrolled : SyncResult
    data object Unauthorized : SyncResult
    data class Error(val message: String) : SyncResult
}

class SyncEngine(
    private val store: SyncStore,
    private val collector: TelemetrySource,
    private val applier: PolicyExecutor,
    private val apiProvider: (String, String) -> MdmApi,
    private val now: () -> String = { Instant.now().toString() },
) {
    constructor(context: Context) : this(
        store = DeviceStore(context),
        collector = TelemetryCollector(context),
        applier = PolicyApplier(context),
        apiProvider = { url, token -> ApiFactory.create(url, token) },
    )

    suspend fun sync(): SyncResult {
        val serverUrl = store.serverUrl ?: return SyncResult.Error("server URL not configured")
        val deviceToken = store.deviceToken ?: return SyncResult.NotEnrolled
        val snapshot = collector.collect()

        return try {
            val api = apiProvider(serverUrl, deviceToken)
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
                policySummary = describePolicy(sync.group.policy),
                syncedAt = now(),
            )
            store.updateSyncState(state)
            Log.i(TAG, "sync complete: $state ($messages)")
            SyncResult.Success(state, messages)
        } catch (e: HttpException) {
            if (e.code() == 401) {
                Log.w(TAG, "device token rejected")
                SyncResult.Unauthorized
            } else {
                Log.w(TAG, "sync failed", e)
                SyncResult.Error(e.readableMessage())
            }
        } catch (e: Exception) {
            Log.w(TAG, "sync failed", e)
            SyncResult.Error(e.readableMessage())
        }
    }

    private companion object {
        const val TAG = "MdmSync"
    }
}
