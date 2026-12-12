package com.example.mdmpoc

import android.app.Application
import com.example.mdmpoc.sync.MdmSyncWorker

class MdmApp : Application() {
    override fun onCreate() {
        super.onCreate()
        MdmSyncWorker.schedulePeriodic(this)
    }
}
