package com.example.mdmpoc

import com.example.mdmpoc.data.AckRequest
import com.example.mdmpoc.data.DeviceCommand
import com.example.mdmpoc.data.DeviceInfo
import com.example.mdmpoc.data.EnrollRequest
import com.example.mdmpoc.data.EnrollResponse
import com.example.mdmpoc.data.Group
import com.example.mdmpoc.data.Policy
import com.example.mdmpoc.data.SyncResponse
import com.example.mdmpoc.data.SyncState
import com.example.mdmpoc.data.SyncStore
import com.example.mdmpoc.data.TelemetryRequest
import com.example.mdmpoc.data.TelemetryResponse
import com.example.mdmpoc.network.MdmApi
import com.example.mdmpoc.policy.ApplyResult
import com.example.mdmpoc.policy.PolicyExecutor
import com.example.mdmpoc.sync.SyncEngine
import com.example.mdmpoc.sync.SyncResult
import com.example.mdmpoc.telemetry.TelemetrySnapshot
import com.example.mdmpoc.telemetry.TelemetrySource
import java.io.IOException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

class SyncEngineTest {
    private val policy = Policy(
        cameraDisabled = true,
        disallowUnknownSources = true,
        disallowFactoryReset = false,
        minSecurityPatch = "2026-01-01",
    )

    private fun syncResponse(version: Int, commands: List<DeviceCommand> = emptyList()): SyncResponse =
        SyncResponse(
            device = DeviceInfo(id = "device-1", deviceUid = "uid-1", groupId = "group-1"),
            group = Group(id = "group-1", name = "Default", policy = policy, policyVersion = version),
            commands = commands,
        )

    private fun engine(
        store: FakeStore,
        collector: FakeCollector = FakeCollector(),
        executor: FakeExecutor = FakeExecutor(),
        api: FakeApi,
    ): Pair<SyncEngine, FakeExecutor> = Pair(
        SyncEngine(
            store = store,
            collector = collector,
            applier = executor,
            apiProvider = { _, _ -> api },
            now = { "2026-12-12T00:00:00Z" },
        ),
        executor,
    )

    @Test
    fun `applies a new policy version and reports telemetry`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 0)
        val api = FakeApi(syncResponse(2))
        val (subject, executor) = engine(store, api = api)

        val result = subject.sync()

        assertTrue(result is SyncResult.Success)
        assertEquals(1, executor.applied)
        assertEquals(2, store.state.appliedPolicyVersion)
        assertEquals("APPLIED", store.state.policyStatus)
        assertEquals("COMPLIANT", store.state.complianceStatus)
        assertEquals("2026-12-12T00:00:00Z", store.state.lastSync)
        assertTrue(store.state.policySummary.contains("camera off"))
        assertEquals(2, api.telemetryRequests.single().appliedPolicyVersion)
    }

    @Test
    fun `skips applying when the policy version is unchanged`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 2, policyStatus = "APPLIED")
        val api = FakeApi(syncResponse(2))
        val (subject, executor) = engine(store, api = api)

        val result = subject.sync()

        assertTrue(result is SyncResult.Success)
        assertEquals(0, executor.applied)
        assertEquals("APPLIED", store.state.policyStatus)
    }

    @Test
    fun `records a failed apply without advancing the version`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 1)
        val api = FakeApi(syncResponse(2))
        val executor = FakeExecutor(ApplyResult(false, listOf("dpm rejected")))
        val (subject, _) = engine(store, executor = executor, api = api)

        val result = subject.sync()

        val success = result as SyncResult.Success
        assertEquals(1, store.state.appliedPolicyVersion)
        assertEquals("FAILED", store.state.policyStatus)
        assertEquals("FAILED", success.state.policyStatus)
    }

    @Test
    fun `treats a 401 as unauthorized instead of retryable`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 1)
        val api = FakeApi(syncResponse(1), syncError = httpError(401))
        val (subject, executor) = engine(store, api = api)

        val result = subject.sync()

        assertEquals(SyncResult.Unauthorized, result)
        assertEquals(0, executor.applied)
        assertEquals(1, store.appliedPolicyVersion)
    }

    @Test
    fun `executes and acknowledges queued commands`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 1)
        val commands = listOf(
            DeviceCommand(id = "cmd-sync", type = "SYNC_POLICY"),
            DeviceCommand(id = "cmd-lock", type = "LOCK_NOW"),
        )
        val api = FakeApi(syncResponse(1, commands))
        val (subject, executor) = engine(store, api = api)

        subject.sync()

        assertEquals(listOf("LOCK_NOW"), executor.commands)
        assertEquals(listOf("cmd-sync", "cmd-lock"), api.acks.map { it.first })
        assertTrue(api.acks.all { it.second.status == "ACKED" })
    }

    @Test
    fun `falls back to local compliance when telemetry fails`() = kotlinx.coroutines.runBlocking {
        val store = FakeStore(appliedPolicyVersion = 1)
        val collector = FakeCollector(patch = "2026-06-01")
        val api = FakeApi(syncResponse(1), telemetryError = IOException("offline"))
        val (subject, _) = engine(store, collector = collector, api = api)

        val result = subject.sync()

        assertEquals("COMPLIANT", (result as SyncResult.Success).state.complianceStatus)
    }

    private fun httpError(code: Int): HttpException =
        HttpException(Response.error<Any>(code, "{}".toResponseBody("application/json".toMediaType())))

    private class FakeStore(
        override var serverUrl: String? = "http://test",
        override var deviceToken: String? = "device-token",
        override var appliedPolicyVersion: Int = 0,
        override var policyStatus: String = "PENDING",
        var state: SyncState = SyncState(),
    ) : SyncStore {
        override fun toSyncState(): SyncState = state
        override fun updateSyncState(state: SyncState) {
            this.state = state
        }
    }

    private class FakeCollector(private val patch: String = "2026-06-01") : TelemetrySource {
        override fun collect(): TelemetrySnapshot = TelemetrySnapshot(
            manufacturer = "Test",
            model = "Fake",
            osVersion = "15",
            sdkInt = 35,
            securityPatch = patch,
            isDeviceOwner = true,
        )
    }

    private class FakeExecutor(
        private val result: ApplyResult = ApplyResult(true, listOf("ok")),
    ) : PolicyExecutor {
        var applied = 0
        val commands = mutableListOf<String>()

        override fun isDeviceOwner(): Boolean = true

        override fun applyPolicy(policy: Policy): ApplyResult {
            applied++
            return result
        }

        override fun executeCommand(type: String): ApplyResult {
            commands += type
            return result
        }
    }

    private class FakeApi(
        private val response: SyncResponse,
        private val syncError: Exception? = null,
        private val telemetryError: Exception? = null,
    ) : MdmApi {
        val acks = mutableListOf<Pair<String, AckRequest>>()
        val telemetryRequests = mutableListOf<TelemetryRequest>()

        override suspend fun enroll(body: EnrollRequest): EnrollResponse = error("not used")

        override suspend fun sync(): SyncResponse {
            syncError?.let { throw it }
            return response
        }

        override suspend fun telemetry(body: TelemetryRequest): TelemetryResponse {
            telemetryRequests += body
            telemetryError?.let { throw it }
            return TelemetryResponse("COMPLIANT", response.group.policyVersion, response.device)
        }

        override suspend fun ack(commandId: String, body: AckRequest) {
            acks += commandId to body
        }
    }
}
