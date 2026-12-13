package com.example.mdmpoc.sync

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.example.mdmpoc.enroll.EnrollmentManager

class ProvisioningEnrollWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val serverUrl = inputData.getString(KEY_SERVER) ?: return Result.failure()
        val token = inputData.getString(KEY_TOKEN) ?: return Result.failure()
        return if (EnrollmentManager(applicationContext).enroll(serverUrl, token).isSuccess) {
            MdmSyncWorker.schedulePeriodic(applicationContext)
            MdmSyncWorker.syncNow(applicationContext)
            Result.success()
        } else {
            Result.retry()
        }
    }

    companion object {
        private const val WORK_NAME = "mdm-provisioning-enroll"
        private const val KEY_SERVER = "server_url"
        private const val KEY_TOKEN = "enroll_token"

        fun enqueue(context: Context, serverUrl: String, token: String) {
            val request = OneTimeWorkRequestBuilder<ProvisioningEnrollWorker>()
                .setInputData(workDataOf(KEY_SERVER to serverUrl, KEY_TOKEN to token))
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, request)
        }
    }
}
