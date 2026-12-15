import {
	createHash,
	createCipheriv,
	createDecipheriv,
	randomBytes,
	timingSafeEqual
} from 'node:crypto'

export function generateApiKey() {
	return `wsk_${randomBytes(32).toString('base64url')}`
}

export function hashApiKey(apiKey) {
	return createHash('sha256').update(apiKey, 'utf8').digest('hex')
}

export function parseApiKeyAuthorization(value) {
	const match = /^Bearer\s+(wsk_[A-Za-z0-9_-]{43})$/i.exec(value || '')
	return match ? match[1] : null
}

export function encryptJson(value, key, associatedData = '') {
	const iv = randomBytes(12)
	const cipher = createCipheriv('aes-256-gcm', key, iv)
	if (associatedData) cipher.setAAD(Buffer.from(associatedData))
	const ciphertext = Buffer.concat([
		cipher.update(JSON.stringify(value), 'utf8'),
		cipher.final()
	])
	const tag = cipher.getAuthTag()

	return [iv, tag, ciphertext].map(part => part.toString('base64')).join('.')
}

export function decryptJson(value, key, associatedData = '') {
	const parts = value.split('.')
	if (parts.length !== 3) {
		throw new Error('Encrypted WhatsApp state has an invalid format')
	}

	const [iv, tag, ciphertext] = parts.map(part => Buffer.from(part, 'base64'))
	if (iv.length !== 12 || tag.length !== 16) {
		throw new Error('Encrypted WhatsApp state has invalid parameters')
	}

	const decipher = createDecipheriv('aes-256-gcm', key, iv)
	if (associatedData) decipher.setAAD(Buffer.from(associatedData))
	decipher.setAuthTag(tag)
	const plaintext = Buffer.concat([
		decipher.update(ciphertext),
		decipher.final()
	]).toString('utf8')

	return JSON.parse(plaintext)
}

export function safeStringEqual(left, right) {
	if (typeof left !== 'string' || typeof right !== 'string') return false
	const leftBuffer = Buffer.from(left)
	const rightBuffer = Buffer.from(right)
	return leftBuffer.length === rightBuffer.length &&
		timingSafeEqual(leftBuffer, rightBuffer)
}
