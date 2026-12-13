package com.example.mdmpoc.push

fun String.toWebSocketUrl(): String {
    val base = trim().trimEnd('/')
    return when {
        base.startsWith("https://") -> "wss://" + base.removePrefix("https://")
        base.startsWith("http://") -> "ws://" + base.removePrefix("http://")
        base.startsWith("wss://") || base.startsWith("ws://") -> base
        else -> base
    }
}

fun isCommandNotification(text: String): Boolean = text.contains("\"command_id\"")
