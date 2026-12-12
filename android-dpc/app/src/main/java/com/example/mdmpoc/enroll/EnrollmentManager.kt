package com.example.mdmpoc.enroll

import android.content.Context
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.data.EnrollRequest
import com.example.mdmpoc.network.ApiFactory
import com.example.mdmpoc.network.readableMessage
import com.example.mdmpoc.telemetry.TelemetryCollector

class EnrollmentManager(
    private val context: Context,
    private val store: DeviceStore = DeviceStore(context),
    private val collector: TelemetryCollector = TelemetryCollector(context),
) {
    suspend fun enroll(serverUrl: String, enrollToken: String): Result<Unit> = try {
        require(serverUrl.isNotBlank()) { "server URL is required" }
        require(enrollToken.isNotBlank()) { "enrollment token is required" }
        val snapshot = collector.collect()
        val response = ApiFactory.create(serverUrl, null).enroll(
            EnrollRequest(
                enrollToken = enrollToken.trim(),
                deviceUid = store.deviceUid,
                model = snapshot.model,
                manufacturer = snapshot.manufacturer,
                osVersion = snapshot.osVersion,
                sdkInt = snapshot.sdkInt,
                securityPatch = snapshot.securityPatch,
            )
        )
        store.saveEnrollment(serverUrl, response.deviceToken, response.groupName)
        Result.success(Unit)
    } catch (e: Exception) {
        Result.failure(IllegalStateException(e.readableMessage(), e))
    }
}
