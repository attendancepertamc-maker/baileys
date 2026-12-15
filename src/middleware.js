import { randomBytes } from 'node:crypto'
import { safeStringEqual } from './security.js'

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
