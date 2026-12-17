export const AUTO_REPLY_SESSION_TTL_MS = 5 * 60 * 1000

const MAX_REPLY_LENGTH = 4096
const MAX_KEYWORD_LENGTH = 100
const DEFAULT_EXIT_KEYWORD = 'keluar'
const DEFAULT_EXIT_MESSAGE = 'Baik, menu ditutup.'

export class AutomationConfigError extends Error {
	constructor(message) {
		super(message)
		this.name = 'AutomationConfigError'
	}
}

export function createDefaultAutomationConfig() {
	return {
		enabled: false,
		triggerMode: 'keywords',
		triggerKeywords: [],
		fallbackText: 'Pilihan tidak dikenali. Silakan coba lagi.',
		exitKeyword: DEFAULT_EXIT_KEYWORD,
		exitMessage: DEFAULT_EXIT_MESSAGE,
		menu: {
			id: 'root',
			prompt: 'Halo! Silakan pilih topik:',
			options: [{ label: 'Informasi', reply: 'Ubah balasan ini di pengaturan automasi.' }]
		}
	}
}

function isRecord(value) {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeText(value) {
	return value.trim().toLowerCase()
}

function validateMenuNode(node, depth, ids) {
	if (!isRecord(node)) throw new AutomationConfigError('Struktur menu tidak valid.')
	if (depth > 3) throw new AutomationConfigError('Menu tidak boleh lebih dari 3 tingkat.')
	if (typeof node.id !== 'string' || !/^[\w-]{1,64}$/.test(node.id) || ids.has(node.id)) {
		throw new AutomationConfigError('ID menu tidak valid atau digunakan lebih dari sekali.')
	}
	ids.add(node.id)

	if (typeof node.prompt !== 'string' || !node.prompt.trim() || node.prompt.length > MAX_REPLY_LENGTH) {
		throw new AutomationConfigError('Setiap tingkat menu harus memiliki pertanyaan maksimal 4096 karakter.')
	}
	if (!Array.isArray(node.options) || node.options.length === 0) {
		throw new AutomationConfigError('Setiap tingkat menu harus memiliki minimal satu pilihan.')
	}

	const labels = new Set()
	const options = node.options.map(option => {
		if (!isRecord(option) || typeof option.label !== 'string') {
			throw new AutomationConfigError('Setiap pilihan harus memiliki label.')
		}
		const label = option.label.trim()
		if (!label || label.length > 200) {
			throw new AutomationConfigError('Label pilihan wajib diisi dan maksimal 200 karakter.')
		}
		const normalizedLabel = normalizeText(label)
		if (labels.has(normalizedLabel)) {
			throw new AutomationConfigError('Label pilihan pada tingkat yang sama tidak boleh duplikat.')
		}
		labels.add(normalizedLabel)

		const hasBack = option.back === true
		const hasNext = option.next !== undefined && option.next !== null
		const hasReply = option.reply !== undefined
		if (Number(hasBack) + Number(hasNext) + Number(hasReply) !== 1) {
			throw new AutomationConfigError('Setiap pilihan harus memiliki satu tindakan: submenu, kembali, atau balasan akhir.')
		}

		if (hasBack) {
			if (depth === 1) {
				throw new AutomationConfigError('Tindakan kembali hanya tersedia di dalam submenu.')
			}
			return { label, back: true }
		}

		if (hasNext) {
			if (depth >= 3) {
				throw new AutomationConfigError('Menu tidak boleh lebih dari 3 tingkat.')
			}
			return { label, next: validateMenuNode(option.next, depth + 1, ids) }
		}

		if (typeof option.reply !== 'string' || !option.reply.trim() || option.reply.length > MAX_REPLY_LENGTH) {
			throw new AutomationConfigError('Balasan akhir wajib diisi dan maksimal 4096 karakter.')
		}
		return { label, reply: option.reply.trim() }
	})

	const formattedMenu = `${node.prompt.trim()}\n\n${options
		.map((option, index) => `${index + 1}. ${option.label}`)
		.join('\n')}`
	if (formattedMenu.length > MAX_REPLY_LENGTH) {
		throw new AutomationConfigError('Pertanyaan dan pilihan menu melebihi 4096 karakter.')
	}

	return { id: node.id, prompt: node.prompt.trim(), options }
}

export function validateAutomationConfig(input) {
	if (!isRecord(input)) throw new AutomationConfigError('Konfigurasi automasi tidak valid.')
	const exitKeyword = input.exitKeyword ?? DEFAULT_EXIT_KEYWORD
	const exitMessage = input.exitMessage ?? DEFAULT_EXIT_MESSAGE
	if (typeof input.enabled !== 'boolean') {
		throw new AutomationConfigError('Status automasi tidak valid.')
	}
	if (!['keywords', 'any_message'].includes(input.triggerMode)) {
		throw new AutomationConfigError('Mode pemicu tidak valid.')
	}
	if (!Array.isArray(input.triggerKeywords)) {
		throw new AutomationConfigError('Daftar keyword pemicu tidak valid.')
	}

	const seenKeywords = new Set()
	const triggerKeywords = input.triggerKeywords.map(keyword => {
		if (typeof keyword !== 'string') {
			throw new AutomationConfigError('Keyword pemicu harus berupa teks.')
		}
		const value = keyword.trim()
		if (!value || value.length > MAX_KEYWORD_LENGTH) {
			throw new AutomationConfigError('Keyword wajib diisi dan maksimal 100 karakter.')
		}
		const normalized = normalizeText(value)
		if (seenKeywords.has(normalized)) {
			throw new AutomationConfigError('Keyword pemicu tidak boleh duplikat.')
		}
		seenKeywords.add(normalized)
		return value
	})

	if (input.enabled && input.triggerMode === 'keywords' && triggerKeywords.length === 0) {
		throw new AutomationConfigError('Tambahkan minimal satu keyword pemicu.')
	}
	if (triggerKeywords.length > 50) {
		throw new AutomationConfigError('Maksimal 50 keyword pemicu.')
	}
	if (typeof input.fallbackText !== 'string' ||
		(input.enabled && !input.fallbackText.trim()) ||
		input.fallbackText.length > MAX_REPLY_LENGTH) {
		throw new AutomationConfigError('Balasan fallback wajib diisi dan maksimal 4096 karakter.')
	}
	if (typeof exitKeyword !== 'string' ||
		!exitKeyword.trim() ||
		exitKeyword.length > MAX_KEYWORD_LENGTH) {
		throw new AutomationConfigError('Keyword keluar wajib diisi dan maksimal 100 karakter.')
	}
	if (typeof exitMessage !== 'string' ||
		(input.enabled && !exitMessage.trim()) ||
		exitMessage.length > MAX_REPLY_LENGTH) {
		throw new AutomationConfigError('Pesan penutup wajib diisi dan maksimal 4096 karakter.')
	}

	return {
		enabled: input.enabled,
		triggerMode: input.triggerMode,
		triggerKeywords,
		fallbackText: input.fallbackText.trim(),
		exitKeyword: exitKeyword.trim(),
		exitMessage: exitMessage.trim(),
		menu: validateMenuNode(input.menu, 1, new Set())
	}
}

export function findMenuNode(menu, nodeId) {
	if (menu.id === nodeId) return menu
	for (const option of menu.options) {
		if (option.next) {
			const match = findMenuNode(option.next, nodeId)
			if (match) return match
		}
	}
	return null
}

function findParentMenuNode(menu, childNodeId) {
	for (const option of menu.options) {
		if (!option.next) continue
		if (option.next.id === childNodeId) return menu
		const parent = findParentMenuNode(option.next, childNodeId)
		if (parent) return parent
	}
	return null
}

export function formatMenu(node) {
	return `${node.prompt}\n\n${node.options
		.map((option, index) => `${index + 1}. ${option.label}`)
		.join('\n')}`
}

export function matchMenuOption(node, input) {
	const value = normalizeText(input)
	if (!value) return null

	if (/^\d+$/.test(value)) {
		const index = Number(value) - 1
		if (Number.isSafeInteger(index) && index >= 0 && index < node.options.length) {
			return node.options[index]
		}
	}

	return node.options.find(option => normalizeText(option.label) === value) || null
}

export function matchesTrigger(text, keywords) {
	const message = normalizeText(text)
	return keywords.some(keyword => message.includes(normalizeText(keyword)))
}

export function isPrivateChatJid(jid) {
	return typeof jid === 'string' &&
		(jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid'))
}

export function resolveAutoReply(automation, session, text, now = Date.now()) {
	if (!automation.enabled) {
		return { action: 'ignore', clearSession: Boolean(session) }
	}

	const currentNode = session && Number(session.expiresAt) > now
		? findMenuNode(automation.menu, session.currentNodeId)
		: null
	const shouldStart = automation.triggerMode === 'any_message' ||
		matchesTrigger(text, automation.triggerKeywords)

	if (!currentNode) {
		if (!shouldStart) {
			return { action: 'ignore', clearSession: Boolean(session) }
		}
		return {
			action: 'reply',
			text: formatMenu(automation.menu),
			session: {
				currentNodeId: automation.menu.id,
				expiresAt: now + AUTO_REPLY_SESSION_TTL_MS
			}
		}
	}

	if (normalizeText(text) === normalizeText(automation.exitKeyword)) {
		return { action: 'reply', text: automation.exitMessage, clearSession: true }
	}
	const option = matchMenuOption(currentNode, text)
	if (!option) {
		return {
			action: 'reply',
			text: automation.fallbackText,
			session: {
				currentNodeId: currentNode.id,
				expiresAt: now + AUTO_REPLY_SESSION_TTL_MS
			}
		}
	}

	if (option.next) {
		return {
			action: 'reply',
			text: formatMenu(option.next),
			session: {
				currentNodeId: option.next.id,
				expiresAt: now + AUTO_REPLY_SESSION_TTL_MS
			}
		}
	}

	if (option.back) {
		const parentNode = findParentMenuNode(automation.menu, currentNode.id)
		if (!parentNode) throw new Error('Menu kembali tidak memiliki tingkat induk.')
		return {
			action: 'reply',
			text: formatMenu(parentNode),
			session: {
				currentNodeId: parentNode.id,
				expiresAt: now + AUTO_REPLY_SESSION_TTL_MS
			}
		}
	}

	return { action: 'reply', text: option.reply, clearSession: true }
}
