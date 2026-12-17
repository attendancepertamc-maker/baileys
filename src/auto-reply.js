import { pool } from './db.js'
import {
	AUTO_REPLY_SESSION_TTL_MS,
	AutomationConfigError,
	createDefaultAutomationConfig,
	resolveAutoReply,
	validateAutomationConfig
} from './auto-reply-flow.js'

const senderQueues = new Map()
const conversations = new Map()

function parseJson(value) {
	return typeof value === 'string' ? JSON.parse(value) : value
}

function mapStoredFlow(row) {
	return validateAutomationConfig({
		enabled: Boolean(row.enabled),
		triggerMode: row.trigger_mode,
		triggerKeywords: parseJson(row.trigger_keywords),
		fallbackText: row.fallback_text,
		exitKeyword: row.exit_keyword,
		exitMessage: row.exit_message,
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
		 (tenant_id, enabled, trigger_mode, trigger_keywords, fallback_text, exit_keyword, exit_message, menu_json)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE enabled = VALUES(enabled),
		 trigger_mode = VALUES(trigger_mode),
		 trigger_keywords = VALUES(trigger_keywords),
		 fallback_text = VALUES(fallback_text),
		 exit_keyword = VALUES(exit_keyword),
		 exit_message = VALUES(exit_message),
		 menu_json = VALUES(menu_json)`,
		[
			tenantId,
			automation.enabled,
			automation.triggerMode,
			JSON.stringify(automation.triggerKeywords),
			automation.fallbackText,
			automation.exitKeyword,
			automation.exitMessage,
			JSON.stringify(automation.menu)
		]
	)
	return automation
}

function conversationKey(tenantId, senderJid) {
	return `${tenantId}:${senderJid}`
}

function getConversation(tenantId, senderJid, now) {
	for (const [key, conversation] of conversations) {
		if (conversation.expiresAt <= now) conversations.delete(key)
	}

	const key = conversationKey(tenantId, senderJid)
	return conversations.get(key) || null
}

async function processIncomingText(tenantId, senderJid, text, sendText) {
	const automation = await getAutomationConfig(tenantId)
	const key = conversationKey(tenantId, senderJid)
	if (!automation.enabled) {
		conversations.delete(key)
		return
	}

	const now = Date.now()
	const session = getConversation(tenantId, senderJid, now)
	const outcome = resolveAutoReply(automation, session, text, now)

	if (outcome.action === 'ignore') {
		if (outcome.clearSession) conversations.delete(key)
		return
	}

	await sendText(outcome.text)
	if (outcome.session) {
		conversations.set(key, outcome.session)
	} else if (outcome.clearSession) {
		conversations.delete(key)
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
