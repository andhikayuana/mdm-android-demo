package com.example.mdmpoc.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.example.mdmpoc.MainActivity
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.sync.MdmSyncWorker
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

class PushSocketService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .pingInterval(30, TimeUnit.SECONDS)
        .build()
    private var socket: WebSocket? = null
    private var reconnectAttempt = 0
    private var generation = 0
    private var stopped = false

    override fun onCreate() {
        super.onCreate()
        createChannel()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification("Connecting"), type)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val store = DeviceStore(this)
        val serverUrl = store.serverUrl
        val token = store.deviceToken
        if (serverUrl.isNullOrBlank() || token.isNullOrBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }
        connect(serverUrl, token)
        return START_STICKY
    }

    private fun connect(serverUrl: String, token: String) {
        if (stopped) return
        val gen = ++generation
        socket?.cancel()
        val request = Request.Builder()
            .url(serverUrl.toWebSocketUrl().trimEnd('/') + "/api/devices/me/ws")
            .header("Authorization", "Bearer $token")
            .build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (gen != generation) return
                reconnectAttempt = 0
                android.util.Log.i("MdmPush", "socket connected")
                updateNotification("Connected")
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (gen != generation) return
                android.util.Log.i("MdmPush", "message: $text")
                if (isCommandNotification(text)) MdmSyncWorker.syncNow(applicationContext)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                if (gen != generation) return
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (gen != generation) return
                scheduleReconnect(gen)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (gen != generation) return
                android.util.Log.w("MdmPush", "socket failure: ${t.message} code=${response?.code}")
                if (response?.code == 401) {
                    updateNotification("Re-enrollment required")
                    stopped = true
                    stopSelf()
                    return
                }
                scheduleReconnect(gen)
            }
        })
    }

    private fun scheduleReconnect(gen: Int) {
        if (stopped || gen != generation) return
        val delay = (1000L shl reconnectAttempt.coerceAtMost(5)).coerceAtMost(30_000L)
        reconnectAttempt++
        updateNotification("Reconnecting in ${delay / 1000}s")
        handler.postDelayed({
            if (stopped || gen != generation) return@postDelayed
            val store = DeviceStore(this)
            val serverUrl = store.serverUrl
            val token = store.deviceToken
            if (!serverUrl.isNullOrBlank() && !token.isNullOrBlank()) connect(serverUrl, token)
        }, delay)
    }

    private fun updateNotification(status: String) {
        getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, notification(status))
    }

    private fun notification(status: String) = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.stat_notify_sync)
        .setContentTitle("MDM command channel")
        .setContentText(status)
        .setOngoing(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setContentIntent(
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        )
        .build()

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        manager?.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "MDM command channel", NotificationManager.IMPORTANCE_LOW)
        )
    }

    override fun onDestroy() {
        stopped = true
        handler.removeCallbacksAndMessages(null)
        socket?.close(1000, "service stopped")
        client.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "mdm_push"
        private const val NOTIFICATION_ID = 4101

        fun start(context: Context) {
            runCatching {
                ContextCompat.startForegroundService(
                    context,
                    Intent(context, PushSocketService::class.java),
                )
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, PushSocketService::class.java))
        }
    }
}
