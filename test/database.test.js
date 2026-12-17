import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('database schema uses indexed tenant relationships without foreign keys', async () => {
	const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8')

	assert.doesNotMatch(schema, /\bFOREIGN\s+KEY\b|\bREFERENCES\b/i)
	assert.match(schema, /email VARCHAR\(254\) CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL/)
	assert.match(schema, /KEY users_tenant_idx \(tenant_id\)/)
	assert.match(schema, /PRIMARY KEY \(tenant_id\)/)
	assert.doesNotMatch(schema, /CREATE TABLE IF NOT EXISTS (messages|auto_reply_sessions) \(/)
	assert.match(schema, /CREATE TABLE IF NOT EXISTS api_keys \(/)
	assert.match(schema, /UNIQUE KEY api_keys_hash_unique \(key_hash\)/)
	assert.match(schema, /KEY api_keys_tenant_active_idx \(tenant_id, revoked_at\)/)
	assert.match(schema, /CREATE TABLE IF NOT EXISTS auto_reply_flows \(/)
	assert.match(schema, /exit_keyword VARCHAR\(100\) NOT NULL DEFAULT 'keluar'/)
	assert.match(schema, /exit_message TEXT NOT NULL/)
})
