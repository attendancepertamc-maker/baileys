import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import {
	decryptJson,
	encryptJson,
	generateApiKey,
	hashApiKey,
	parseApiKeyAuthorization,
	safeStringEqual
} from '../src/security.js'
import { isValidPassword, normalizePhoneNumber, validateMessage } from '../src/validation.js'

test('encrypted auth data round-trips and rejects tampering', () => {
	const key = randomBytes(32)
	const encrypted = encryptJson({ creds: { registered: true } }, key, 'tenant:42')
	assert.deepEqual(
		decryptJson(encrypted, key, 'tenant:42'),
		{ creds: { registered: true } }
	)
	assert.throws(() => decryptJson(encrypted, key, 'tenant:43'))

	const [iv, tag, data] = encrypted.split('.')
	const corrupted = `${iv}.${tag}.${Buffer.from(data, 'base64').toString('base64').slice(0, -4)}AAAA`
	assert.throws(() => decryptJson(corrupted, key))
})

test('constant-time token comparison rejects unequal values', () => {
	assert.equal(safeStringEqual('same-token', 'same-token'), true)
	assert.equal(safeStringEqual('same-token', 'other-token'), false)
	assert.equal(safeStringEqual('short', 'longer'), false)
})

test('API keys are random bearer tokens and are stored as deterministic hashes', () => {
	const firstKey = generateApiKey()
	const secondKey = generateApiKey()
	assert.match(firstKey, /^wsk_[A-Za-z0-9_-]{43}$/)
	assert.notEqual(firstKey, secondKey)
	assert.equal(hashApiKey(firstKey), hashApiKey(firstKey))
	assert.notEqual(hashApiKey(firstKey), hashApiKey(secondKey))
	assert.match(hashApiKey(firstKey), /^[a-f0-9]{64}$/)
	assert.equal(parseApiKeyAuthorization(`Bearer ${firstKey}`), firstKey)
	assert.equal(parseApiKeyAuthorization(`bearer ${firstKey}`), firstKey)
	assert.equal(parseApiKeyAuthorization(firstKey), null)
	assert.equal(parseApiKeyAuthorization('Bearer invalid'), null)
})

test('phone and message validators accept bounded manual-message input', () => {
	assert.equal(normalizePhoneNumber('+628123456789'), '628123456789')
	assert.equal(normalizePhoneNumber('0123456789'), null)
	assert.equal(normalizePhoneNumber('123'), null)
	assert.equal(validateMessage('  Halo  '), 'Halo')
	assert.equal(validateMessage('   '), null)
	assert.equal(validateMessage('x'.repeat(4097)), null)
})

test('password validator accepts 8 to 72 characters', () => {
	assert.equal(isValidPassword('a'.repeat(7)), false)
	assert.equal(isValidPassword('a'.repeat(8)), true)
	assert.equal(isValidPassword('a'.repeat(72)), true)
	assert.equal(isValidPassword('a'.repeat(73)), false)
})
