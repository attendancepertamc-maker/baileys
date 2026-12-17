import test from 'node:test'
import assert from 'node:assert/strict'
import {
	AUTO_REPLY_SESSION_TTL_MS,
	createDefaultAutomationConfig,
	formatMenu,
	isPrivateChatJid,
	matchMenuOption,
	matchesTrigger,
	resolveAutoReply,
	validateAutomationConfig
} from '../src/auto-reply-flow.js'

function createMenu(depth, maximumDepth = 3) {
	return {
		id: `node-${depth}`,
		prompt: `Question ${depth}`,
		options: [{
			label: `Option ${depth}`,
			...(depth < maximumDepth
				? { next: createMenu(depth + 1, maximumDepth) }
				: { reply: 'Selesai.' })
		}]
	}
}

function createAutomation(overrides = {}) {
	return validateAutomationConfig({
		...createDefaultAutomationConfig(),
		enabled: true,
		triggerMode: 'keywords',
		triggerKeywords: ['menu'],
		...overrides
	})
}

test('menu validation accepts three levels and rejects a fourth', () => {
	assert.equal(createAutomation({ menu: createMenu(1, 3) }).menu.id, 'node-1')
	assert.throws(
		() => createAutomation({ menu: createMenu(1, 4) }),
		{ message: 'Menu tidak boleh lebih dari 3 tingkat.' }
	)
})

test('trigger keywords use case-insensitive substring matching', () => {
	assert.equal(matchesTrigger('Halo, MENU bantuan?', ['menu']), true)
	assert.equal(matchesTrigger('Halo bantuan?', ['menu']), false)
})

test('only private WhatsApp JIDs are eligible for automatic replies', () => {
	assert.equal(isPrivateChatJid('628123456789@s.whatsapp.net'), true)
	assert.equal(isPrivateChatJid('abc123@lid'), true)
	assert.equal(isPrivateChatJid('120363@g.us'), false)
	assert.equal(isPrivateChatJid('status@broadcast'), false)
	assert.equal(isPrivateChatJid(undefined), false)
})

test('menu choice accepts an ordinal or exact case-insensitive label only', () => {
	const node = {
		options: [
			{ label: 'Bantuan', reply: 'A' },
			{ label: 'Informasi akun', reply: 'B' }
		]
	}

	assert.equal(matchMenuOption(node, '2'), node.options[1])
	assert.equal(matchMenuOption(node, '  BANTUAN '), node.options[0])
	assert.equal(matchMenuOption(node, 'akun'), null)
})

test('trigger starts at root and does not consume the trigger as a menu choice', () => {
	const automation = createAutomation()
	const startTime = 1000
	const outcome = resolveAutoReply(automation, null, 'Tolong tampilkan menu', startTime)

	assert.equal(outcome.action, 'reply')
	assert.equal(outcome.text, formatMenu(automation.menu))
	assert.deepEqual(outcome.session, {
		currentNodeId: automation.menu.id,
		expiresAt: startTime + AUTO_REPLY_SESSION_TTL_MS
	})
})

test('all-message mode starts for the first private text even without a keyword', () => {
	const automation = createAutomation({
		triggerMode: 'any_message',
		triggerKeywords: []
	})
	const outcome = resolveAutoReply(automation, null, 'Hai', 5000)

	assert.equal(outcome.text, formatMenu(automation.menu))
	assert.equal(outcome.session.currentNodeId, automation.menu.id)
})

test('invalid input sends fallback and refreshes the active session expiry', () => {
	const automation = createAutomation({ menu: createMenu(1, 3) })
	const now = 10000
	const outcome = resolveAutoReply(
		automation,
		{ currentNodeId: 'node-2', expiresAt: now + 1000 },
		'not a choice',
		now
	)

	assert.equal(outcome.text, automation.fallbackText)
	assert.equal(outcome.session.currentNodeId, 'node-2')
	assert.equal(outcome.session.expiresAt, now + AUTO_REPLY_SESSION_TTL_MS)
})

test('exit keyword sends the configured closing message and clears the active session', () => {
	const automation = createAutomation({
		exitKeyword: ' selesai ',
		exitMessage: ' Terima kasih, menu ditutup. ',
		menu: {
			id: 'root',
			prompt: 'Menu utama',
			options: [{ label: 'selesai', reply: 'Ini bukan pesan penutup.' }]
		}
	})
	const session = { currentNodeId: automation.menu.id, expiresAt: 11000 }
	const exited = resolveAutoReply(automation, session, ' SELESAI ', 10000)

	assert.equal(exited.action, 'reply')
	assert.equal(exited.text, 'Terima kasih, menu ditutup.')
	assert.equal(exited.clearSession, true)

	const partialKeyword = resolveAutoReply(automation, session, 'saya mau selesai', 10000)
	assert.equal(partialKeyword.text, automation.fallbackText)
	assert.equal(partialKeyword.session.currentNodeId, automation.menu.id)
})

test('back action returns one level and keeps the menu session active', () => {
	const automation = createAutomation({
		menu: {
			id: 'root',
			prompt: 'Menu utama',
			options: [{
				label: 'Informasi',
				next: {
					id: 'child',
					prompt: 'Menu informasi',
					options: [{
						label: 'Detail',
						next: {
							id: 'grandchild',
							prompt: 'Detail informasi',
							options: [{ label: 'Kembali', back: true }]
						}
					}]
				}
			}]
		}
	})
	const now = 12000
	const outcome = resolveAutoReply(
		automation,
		{ currentNodeId: 'grandchild', expiresAt: now + 1000 },
		'KEMBALI',
		now
	)

	assert.equal(outcome.text, formatMenu(automation.menu.options[0].next))
	assert.deepEqual(outcome.session, {
		currentNodeId: 'child',
		expiresAt: now + AUTO_REPLY_SESSION_TTL_MS
	})
})

test('back action is rejected at the root menu', () => {
	assert.throws(
		() => createAutomation({
			menu: {
				id: 'root',
				prompt: 'Menu utama',
				options: [{ label: 'Kembali', back: true }]
			}
		}),
		{ message: 'Tindakan kembali hanya tersedia di dalam submenu.' }
	)
})

test('legacy automation configs receive default exit settings', () => {
	const legacyConfig = createDefaultAutomationConfig()
	delete legacyConfig.exitKeyword
	delete legacyConfig.exitMessage

	const config = validateAutomationConfig(legacyConfig)
	assert.equal(config.exitKeyword, 'keluar')
	assert.equal(config.exitMessage, 'Baik, menu ditutup.')
})

test('a trigger phrase during an active menu is handled as the current choice', () => {
	const automation = createAutomation({ menu: createMenu(1, 3) })
	const now = 20000
	const outcome = resolveAutoReply(
		automation,
		{ currentNodeId: 'node-2', expiresAt: now + 1000 },
		'menu please',
		now
	)

	assert.equal(outcome.text, automation.fallbackText)
	assert.equal(outcome.session.currentNodeId, 'node-2')
})

test('menu transitions advance to a child and clear state after a final reply', () => {
	const automation = createAutomation({ menu: createMenu(1, 3) })
	const now = 30000
	const root = resolveAutoReply(automation, null, 'menu', now)
	const child = resolveAutoReply(automation, root.session, '1', now + 1000)
	const grandchild = resolveAutoReply(automation, child.session, '1', now + 2000)
	const finalReply = resolveAutoReply(automation, grandchild.session, 'Option 3', now + 3000)

	assert.equal(child.session.currentNodeId, 'node-2')
	assert.equal(grandchild.session.currentNodeId, 'node-3')
	assert.equal(finalReply.text, 'Selesai.')
	assert.equal(finalReply.clearSession, true)
})

test('expired sessions restart only when the configured start condition matches', () => {
	const automation = createAutomation()
	const expired = { currentNodeId: 'root', expiresAt: 1000 }

	assert.deepEqual(
		resolveAutoReply(automation, expired, 'no trigger', 1001),
		{ action: 'ignore', clearSession: true }
	)

	const anyMessageAutomation = createAutomation({
		triggerMode: 'any_message',
		triggerKeywords: []
	})
	const restarted = resolveAutoReply(anyMessageAutomation, expired, 'hello', 1001)
	assert.equal(restarted.session.currentNodeId, anyMessageAutomation.menu.id)
	assert.equal(restarted.session.expiresAt, 1001 + AUTO_REPLY_SESSION_TTL_MS)
})

test('disabled automation ignores messages', () => {
	const automation = createDefaultAutomationConfig()
	assert.deepEqual(
		resolveAutoReply(automation, null, 'menu', 1000),
		{ action: 'ignore', clearSession: false }
	)
})
