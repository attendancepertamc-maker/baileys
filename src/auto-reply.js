import { pool } from './db.js'
import {
	AUTO_REPLY_SESSION_TTL_MS,
	AutomationConfigError,
	createDefaultAutomationConfig,
	resolveAutoReply,
	validateAutomationConfig
} from './auto-reply-flow.js'

const senderQueues = new Map()

function parseJson(value) {
	return typeof value === 'string' ? JSON.parse(value) : value
}

function mapStoredFlow(row) {
	return validateAutomationConfig({
		enabled: Boolean(row.enabled),
		triggerMode: row.trigger_mode,
		triggerKeywords: parseJson(row.trigger_keywords),
		fallbackText: row.fallback_text,
		menu: parseJson(row.menu_json)
	})
}

export async function getAutomationConfig(tenantId) {
	const [rows] = await pool.execute(
		`SELECT enabled, trigger_mode, trigger_keywords, fallback_text, menu_json
		 FROM auto_reply_flows WHERE tenant_id = ?`,
		[tenantId]
	)
	return rows.length === 0 ? createDefaultAutomationConfig() : mapStoredFlow(rows[0])
}

export async function saveAutomationConfig(tenantId, input) {
	const automation = validateAutomationConfig(input)
	await pool.execute(
		`INSERT INTO auto_reply_flows
		 (tenant_id, enabled, trigger_mode, trigger_keywords, fallback_text, menu_json)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE enabled = VALUES(enabled),
		 trigger_mode = VALUES(trigger_mode),
		 trigger_keywords = VALUES(trigger_keywords),
		 fallback_text = VALUES(fallback_text),
		 menu_json = VALUES(menu_json)`,
		[
			tenantId,
			automation.enabled,
			automation.triggerMode,
			JSON.stringify(automation.triggerKeywords),
			automation.fallbackText,
			JSON.stringify(automation.menu)
		]
	)
	return automation
}

async function saveConversation(tenantId, senderJid, nodeId, expiresAt) {
	await pool.execute(
		`INSERT INTO auto_reply_sessions (tenant_id, sender_jid, current_node_id, expires_at)
		 VALUES (?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE current_node_id = VALUES(current_node_id),
		 expires_at = VALUES(expires_at)`,
		[tenantId, senderJid, nodeId, expiresAt]
	)
}

async function clearConversation(tenantId, senderJid) {
	await pool.execute(
		'DELETE FROM auto_reply_sessions WHERE tenant_id = ? AND sender_jid = ?',
		[tenantId, senderJid]
	)
}

async function processIncomingText(tenantId, senderJid, text, sendText) {
	const automation = await getAutomationConfig(tenantId)
	if (!automation.enabled) {
		await clearConversation(tenantId, senderJid)
		return
	}

	const now = Date.now()
	await pool.execute(
		'DELETE FROM auto_reply_sessions WHERE tenant_id = ? AND expires_at <= ?',
		[tenantId, now]
	)
	const [rows] = await pool.execute(
		`SELECT current_node_id, expires_at FROM auto_reply_sessions
		 WHERE tenant_id = ? AND sender_jid = ?`,
		[tenantId, senderJid]
	)
	const session = rows.length > 0
		? { currentNodeId: rows[0].current_node_id, expiresAt: rows[0].expires_at }
		: null
	const outcome = resolveAutoReply(automation, session, text, now)

	if (outcome.action === 'ignore') {
		if (outcome.clearSession) await clearConversation(tenantId, senderJid)
		return
	}

	await sendText(outcome.text)
	if (outcome.session) {
		await saveConversation(
			tenantId,
			senderJid,
			outcome.session.currentNodeId,
			outcome.session.expiresAt
		)
	} else if (outcome.clearSession) {
		await clearConversation(tenantId, senderJid)
	}
}

export function handleIncomingAutoReply(tenantId, senderJid, text, sendText) {
	const queueKey = `${tenantId}:${senderJid}`
	const previous = senderQueues.get(queueKey) || Promise.resolve()
	const task = previous.catch(() => {})
		.then(() => processIncomingText(tenantId, senderJid, text, sendText))
	const queued = task.finally(() => {
		if (senderQueues.get(queueKey) === queued) senderQueues.delete(queueKey)
	})
	senderQueues.set(queueKey, queued)
	return queued
}

export { AutomationConfigError }
