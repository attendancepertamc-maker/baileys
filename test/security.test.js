import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { decryptJson, encryptJson, safeStringEqual } from '../src/security.js'
import { normalizePhoneNumber, validateMessage } from '../src/validation.js'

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

test('phone and message validators accept bounded manual-message input', () => {
	assert.equal(normalizePhoneNumber('+628123456789'), '628123456789')
	assert.equal(normalizePhoneNumber('0123456789'), null)
	assert.equal(normalizePhoneNumber('123'), null)
	assert.equal(validateMessage('  Halo  '), 'Halo')
	assert.equal(validateMessage('   '), null)
	assert.equal(validateMessage('x'.repeat(4097)), null)
})
