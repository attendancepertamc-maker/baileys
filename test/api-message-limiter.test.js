import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { createApiMessageLimiter } from '../src/api-message-limiter.js'

test('API message rate limit allows five requests per key per minute', async t => {
	const app = express()
	app.use((req, res, next) => {
		req.apiKey = { id: req.get('x-test-api-key') || 'default' }
		next()
	})
	app.get('/api/messages', createApiMessageLimiter(), (req, res) => {
		res.json({ ok: true })
	})

	const server = app.listen(0, '127.0.0.1')
	await new Promise(resolve => server.once('listening', resolve))
	t.after(() => new Promise((resolve, reject) => {
		server.close(error => error ? reject(error) : resolve())
	}))

	const baseUrl = `http://127.0.0.1:${server.address().port}/api/messages`
	for (let request = 0; request < 5; request += 1) {
		const response = await fetch(baseUrl, { headers: { 'x-test-api-key': 'key-a' } })
		assert.equal(response.status, 200)
	}

	const limitedResponse = await fetch(baseUrl, { headers: { 'x-test-api-key': 'key-a' } })
	assert.equal(limitedResponse.status, 429)
	assert.deepEqual(await limitedResponse.json(), {
		error: 'Batas 5 request per menit untuk API key ini tercapai.'
	})

	const otherKeyResponse = await fetch(baseUrl, { headers: { 'x-test-api-key': 'key-b' } })
	assert.equal(otherKeyResponse.status, 200)
})
