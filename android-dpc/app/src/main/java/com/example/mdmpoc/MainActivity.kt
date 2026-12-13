package com.example.mdmpoc

import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleEventObserver
import com.example.mdmpoc.data.DeviceStore
import com.example.mdmpoc.data.SyncState
import com.example.mdmpoc.enroll.EnrollmentManager
import com.example.mdmpoc.push.PushSocketService
import com.example.mdmpoc.sync.MdmSyncWorker
import com.example.mdmpoc.sync.SyncEngine
import com.example.mdmpoc.sync.SyncResult
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val store = DeviceStore(applicationContext)
        MdmSyncWorker.schedulePeriodic(applicationContext)
        if (store.isEnrolled) PushSocketService.start(applicationContext)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    AppScreen(store)
                }
            }
        }
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun AppScreen(store: DeviceStore) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var enrolled by remember { mutableStateOf(store.isEnrolled) }
    var state by remember { mutableStateOf(store.toSyncState()) }
    var syncing by remember { mutableStateOf(false) }
    var banner by remember { mutableStateOf<String?>(null) }
    var deviceOwner by remember { mutableStateOf(isDeviceOwner(context)) }

    val notificationPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {}
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    val activity = context as? ComponentActivity
    DisposableEffect(activity) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) deviceOwner = isDeviceOwner(context)
        }
        activity?.lifecycle?.addObserver(observer)
        onDispose { activity?.lifecycle?.removeObserver(observer) }
    }

    fun runSync() {
        syncing = true
        banner = "Syncing..."
        scope.launch {
            when (val result = SyncEngine(context.applicationContext).sync()) {
                is SyncResult.Success -> {
                    PushSocketService.start(context.applicationContext)
                    state = result.state
                    banner = if (result.state.policyStatus == "FAILED") {
                        "Sync failed: policy could not be applied"
                    } else {
                        "Sync complete"
                    }
                }
                SyncResult.Unauthorized -> {
                    PushSocketService.stop(context.applicationContext)
                    banner = "Device token rejected. Unenroll and enroll again."
                }
                is SyncResult.Error -> banner = "Sync failed: ${result.message}"
                SyncResult.NotEnrolled -> {
                    PushSocketService.stop(context.applicationContext)
                    enrolled = false
                    banner = null
                }
            }
            syncing = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .semantics { testTagsAsResourceId = true }
    ) {
        if (!enrolled) {
            EnrollmentScreen(deviceOwner = deviceOwner, onEnrolled = {
                PushSocketService.start(context.applicationContext)
                enrolled = true
                runSync()
            })
        } else {
            StatusScreen(
                deviceOwner = deviceOwner,
                state = state,
                syncing = syncing,
                banner = banner,
                onSync = ::runSync,
                onReset = {
                    PushSocketService.stop(context.applicationContext)
                    store.clear()
                    state = store.toSyncState()
                    enrolled = false
                    banner = null
                },
            )
        }
    }
}

private fun isDeviceOwner(context: Context): Boolean =
    context.getSystemService(DevicePolicyManager::class.java)
        ?.isDeviceOwnerApp(context.packageName) == true

@Composable
private fun EnrollmentScreen(deviceOwner: Boolean, onEnrolled: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var serverUrl by remember { mutableStateOf("") }
    var token by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Enrollment", style = MaterialTheme.typography.headlineSmall)
        OwnerBadge(deviceOwner)
        Text(
            "Not enrolled",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )
        OutlinedTextField(
            value = serverUrl,
            onValueChange = { serverUrl = it },
            label = { Text("Server URL") },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("server-url"),
        )
        OutlinedTextField(
            value = token,
            onValueChange = { token = it },
            label = { Text("Enrollment Token") },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("enroll-token"),
        )
        Button(
            onClick = {
                busy = true
                error = null
                scope.launch {
                    val result = EnrollmentManager(context.applicationContext).enroll(serverUrl, token)
                    if (result.isSuccess) {
                        onEnrolled()
                    } else {
                        error = result.exceptionOrNull()?.message ?: "Enrollment failed"
                    }
                    busy = false
                }
            },
            enabled = !busy && token.isNotBlank() && serverUrl.isNotBlank(),
            modifier = Modifier.testTag("enroll-button"),
        ) {
            Text(if (busy) "Enrolling..." else "Enroll Device")
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        HorizontalDivider()
        Text(
            "Provision as Device Owner with:\n" +
                "adb shell dpm set-device-owner ${
                    context.packageName
                }/.admin.MyDeviceAdminReceiver",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun StatusScreen(
    deviceOwner: Boolean,
    state: SyncState,
    syncing: Boolean,
    banner: String?,
    onSync: () -> Unit,
    onReset: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Device status", style = MaterialTheme.typography.headlineSmall)
        OwnerBadge(deviceOwner)
        HorizontalDivider()
        InfoRow("Group", state.groupName.ifBlank { "-" })
        InfoRow("Applied policy version", state.appliedPolicyVersion.toString())
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Compliance", style = MaterialTheme.typography.bodyMedium)
            Text(
                state.complianceStatus,
                color = complianceColor(state.complianceStatus),
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        InfoRow("Policy status", state.policyStatus)
        InfoRow("Policy", state.policySummary.ifBlank { "-" })
        InfoRow("OS", "${state.osVersion} (SDK ${state.sdkInt})")
        InfoRow("Security patch", state.securityPatch.ifBlank { "-" })
        InfoRow("Last sync", state.lastSync ?: "never")
        banner?.let {
            Text(
                it,
                color = if (it.startsWith("Sync failed") || it.startsWith("Device token")) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.primary
                },
            )
        }
        Text(
            "A foreground notification keeps the command channel connected.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Button(
            onClick = onSync,
            enabled = !syncing,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sync-now"),
        ) {
            Text(if (syncing) "Syncing..." else "Sync Now")
        }
        OutlinedButton(
            onClick = onReset,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("unenroll"),
        ) {
            Text("Unenroll device")
        }
    }
}

@Composable
private fun OwnerBadge(deviceOwner: Boolean) {
    Text(
        text = "Device Owner: ${if (deviceOwner) "YES" else "NO"}",
        color = if (deviceOwner) Color(0xFF2FBF71) else Color(0xFFE5534B),
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.testTag("owner-badge"),
    )
}

@Composable
private fun InfoRow(label: String, value: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium)
    }
}

private fun complianceColor(status: String): Color =
    if (status == "COMPLIANT") Color(0xFF2FBF71) else Color(0xFFE5534B)
