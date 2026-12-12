import { applyD1Migrations, env } from 'cloudflare:test'

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)

const users = [
  ['u-admin', 'admin@demo.local', 'pbkdf2$sha256$100000$Hp6s9apT4XviDtOkWBY5SA==$HvY1mC9AcccQfsf2GXXpNfBFqR8NoqKZTb12Ap8GtlA=', 'SUPER_ADMIN'],
  ['u-operator', 'operator@demo.local', 'pbkdf2$sha256$100000$LT7nhUwOJOCFAux8OV1vNQ==$Is0h/CTi+ag9sPkovFgwXsjtp45KEYrVI25FWG4ScDU=', 'OPERATOR'],
  ['u-auditor', 'auditor@demo.local', 'pbkdf2$sha256$100000$Z1XG1kJXQAo8rfLZzzKLrw==$us84djQ2kjjM/GfCK1etDXVc17Arf80JWSAPvJF7xTY=', 'AUDITOR'],
]

await env.DB.batch(
  users.map(([id, email, hash, role]) =>
    env.DB.prepare('INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').bind(
      id,
      email,
      hash,
      role,
      '2026-01-01T00:00:00.000Z'
    )
  )
)
