import { rateLimit } from 'express-rate-limit'

export function createApiMessageLimiter() {
	return rateLimit({
		windowMs: 60 * 1000,
		limit: 5,
		keyGenerator: req => String(req.apiKey.id),
		standardHeaders: 'draft-8',
		legacyHeaders: false,
		handler: (req, res) => res.status(429).json({
			error: 'Batas 5 request per menit untuk API key ini tercapai.'
		})
	})
}
