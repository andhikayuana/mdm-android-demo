package com.example.mdmpoc

import com.example.mdmpoc.push.isCommandNotification
import com.example.mdmpoc.push.toWebSocketUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PushUrlsTest {
    @Test
    fun `maps http urls to websocket urls`() {
        assertEquals("ws://10.0.2.2:8787", "http://10.0.2.2:8787".toWebSocketUrl())
        assertEquals("ws://10.0.2.2:8787", "http://10.0.2.2:8787/".toWebSocketUrl())
        assertEquals("wss://mdm.example.com", "https://mdm.example.com".toWebSocketUrl())
        assertEquals("wss://mdm.example.com", "wss://mdm.example.com/".toWebSocketUrl())
    }

    @Test
    fun `recognises command notifications`() {
        assertTrue(isCommandNotification("""{"command_id":"c1","type":"LOCK_NOW"}"""))
        assertFalse(isCommandNotification("""{"delivered":1}"""))
    }
}
