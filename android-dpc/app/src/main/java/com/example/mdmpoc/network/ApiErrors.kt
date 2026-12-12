package com.example.mdmpoc.network

import com.example.mdmpoc.data.ApiError
import java.io.IOException
import kotlinx.serialization.json.Json
import retrofit2.HttpException

private val errorJson = Json { ignoreUnknownKeys = true }

fun Throwable.readableMessage(): String = when (this) {
    is HttpException -> {
        val body = runCatching { response()?.errorBody()?.string() }.getOrNull()
        val parsed = body?.let {
            runCatching { errorJson.decodeFromString<ApiError>(it).error }.getOrNull()
        }
        parsed ?: when (code()) {
            401 -> "server rejected the request (invalid or expired credentials)"
            403 -> "access denied"
            404 -> "endpoint not found"
            in 500..599 -> "server error (HTTP ${code()})"
            else -> "request failed (HTTP ${code()})"
        }
    }
    is IOException -> "cannot reach server: ${message ?: "network error"}"
    else -> message ?: javaClass.simpleName
}
