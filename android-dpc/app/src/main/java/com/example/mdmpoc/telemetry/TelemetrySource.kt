package com.example.mdmpoc.telemetry

interface TelemetrySource {
    fun collect(): TelemetrySnapshot
}
