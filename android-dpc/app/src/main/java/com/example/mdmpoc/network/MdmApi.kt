package com.example.mdmpoc.network

import com.example.mdmpoc.data.AckRequest
import com.example.mdmpoc.data.EnrollRequest
import com.example.mdmpoc.data.EnrollResponse
import com.example.mdmpoc.data.SyncResponse
import com.example.mdmpoc.data.TelemetryRequest
import com.example.mdmpoc.data.TelemetryResponse
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

interface MdmApi {
    @POST("api/devices/enroll")
    suspend fun enroll(@Body body: EnrollRequest): EnrollResponse

    @GET("api/devices/me/sync")
    suspend fun sync(): SyncResponse

    @POST("api/devices/me/telemetry")
    suspend fun telemetry(@Body body: TelemetryRequest): TelemetryResponse

    @POST("api/devices/me/commands/{id}/ack")
    suspend fun ack(@Path("id") commandId: String, @Body body: AckRequest)
}

object ApiFactory {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun create(serverUrl: String, deviceToken: String?): MdmApi {
        val baseUrl = serverUrl.trim().trimEnd('/') + "/"
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val builder = chain.request().newBuilder()
                if (!deviceToken.isNullOrEmpty()) {
                    builder.header("Authorization", "Bearer $deviceToken")
                }
                chain.proceed(builder.build())
            }
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(MdmApi::class.java)
    }
}
