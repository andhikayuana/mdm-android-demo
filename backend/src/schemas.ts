import { z } from 'zod'

export const policySchema = z.object({
  camera_disabled: z.boolean().default(false),
  disallow_unknown_sources: z.boolean().default(true),
  disallow_factory_reset: z.boolean().default(false),
  kiosk_package: z.string().min(1).nullable().default(null),
  min_security_patch: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
    .default('2026-01-01'),
})

export type Policy = z.infer<typeof policySchema>

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const groupCreateSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  policy: policySchema.optional(),
})

export const tokenCreateSchema = z.object({
  group_id: z.string().min(1),
  ttl_minutes: z.number().int().min(1).max(60 * 24 * 30).default(60 * 24),
})

export const commandCreateSchema = z.object({
  type: z.enum(['SYNC_POLICY', 'LOCK_NOW', 'REBOOT']),
})

export const enrollSchema = z.object({
  enroll_token: z.string().min(1),
  device_uid: z.string().min(1),
  model: z.string().default(''),
  manufacturer: z.string().default(''),
  os_version: z.string().default(''),
  sdk_int: z.number().int().default(0),
  security_patch: z.string().default(''),
})

export const telemetrySchema = z.object({
  os_version: z.string().default(''),
  sdk_int: z.number().int().default(0),
  security_patch: z.string().default(''),
  applied_policy_version: z.number().int().min(0).default(0),
  policy_status: z.enum(['PENDING', 'APPLIED', 'FAILED']).default('PENDING'),
})

export const ackSchema = z.object({
  status: z.enum(['ACKED', 'FAILED']),
  result_message: z.string().default(''),
})

export const roleSchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'OPERATOR', 'AUDITOR']),
})

export function parsePolicy(json: string): Policy {
  return policySchema.parse(JSON.parse(json))
}
