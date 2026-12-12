package com.example.mdmpoc.policy

import com.example.mdmpoc.data.Policy

interface PolicyExecutor {
    fun isDeviceOwner(): Boolean
    fun applyPolicy(policy: Policy): ApplyResult
    fun executeCommand(type: String): ApplyResult
}
