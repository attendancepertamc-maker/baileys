import { randomBytes } from 'node:crypto'
import { pool } from './db.js'
import { hashApiKey, parseApiKeyAuthorization, safeStringEqual } from './security.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function assignCsrfToken(req, res, next) {
	if (!req.session.csrfToken) {
		req.session.csrfToken = randomBytes(32).toString('hex')
	}
	res.locals.csrfToken = req.session.csrfToken
	next()
}

export function verifyCsrfToken(req, res, next) {
	if (SAFE_METHODS.has(req.method)) return next()

	const token = req.body?._csrf || req.get('x-csrf-token')
	if (!safeStringEqual(token, req.session?.csrfToken)) {
		return res.status(403).render('error', {
			title: 'Permintaan ditolak',
			message: 'Token keamanan tidak valid. Muat ulang halaman lalu coba lagi.'
		})
	}

	next()
}

export function requireAuth(req, res, next) {
	if (!req.session?.user) {
		return res.redirect('/login')
	}
	res.locals.currentUser = req.session.user
	next()
}

export async function requireApiKey(req, res, next) {
	res.set('Cache-Control', 'no-store')
	const apiKey = parseApiKeyAuthorization(req.get('authorization'))
	if (!apiKey) {
		return res.status(401)
			.set('WWW-Authenticate', 'Bearer')
			.json({ error: 'API key tidak valid.' })
	}

	try {
		const [rows] = await pool.execute(
			'SELECT id, tenant_id FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL',
			[hashApiKey(apiKey)]
		)
		if (rows.length === 0) {
			return res.status(401)
				.set('WWW-Authenticate', 'Bearer')
				.json({ error: 'API key tidak valid.' })
		}

		await pool.execute(
			'UPDATE api_keys SET last_used_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL',
			[rows[0].id]
		)

		req.apiKey = { id: rows[0].id, tenantId: rows[0].tenant_id }
		return next()
	} catch (error) {
		console.error('[api-auth] API key verification failed', error.code || error.message)
		return res.status(503).json({ error: 'Autentikasi API sementara tidak tersedia.' })
	}
}
