export function normalizePhoneNumber(value) {
	if (typeof value !== 'string') return null
	const trimmed = value.trim()
	if (!/^\+?[1-9]\d{7,14}$/.test(trimmed)) return null
	return trimmed.replace(/^\+/, '')
}

export function validateMessage(value) {
	if (typeof value !== 'string') return null
	const body = value.trim()
	if (body.length === 0 || body.length > 4096) return null
	return body
}

export function isValidPassword(value) {
	return typeof value === 'string' && value.length >= 8 && value.length <= 72
}
