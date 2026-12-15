import express from 'express'
import session from 'express-session'
import { fileURLToPath } from 'node:url'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { pool } from './db.js'
import { config } from './config.js'
import { MySQLSessionStore } from './session-store.js'
import { assignCsrfToken, requireAuth, verifyCsrfToken } from './middleware.js'
import { normalizePhoneNumber, validateMessage } from './validation.js'
import {
	connectTenant,
	disconnectTenant,
	getConnectionStatus,
	sendTenantMessage
} from './whatsapp.js'

const app = express()
app.set('view engine', 'ejs')
app.set('views', fileURLToPath(new URL('../views', import.meta.url)))
app.disable('x-powered-by')
if (config.nodeEnv === 'production') app.set('trust proxy', 1)

app.use(helmet())
app.use(express.urlencoded({ extended: false, limit: '16kb' }))
app.use(express.json({ limit: '16kb' }))
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url)), {
	maxAge: config.nodeEnv === 'production' ? '1h' : 0,
	index: false
}))
app.use(session({
	name: 'portal.sid',
	secret: config.sessionSecret,
	store: new MySQLSessionStore(),
	resave: false,
	saveUninitialized: false,
	cookie: {
		httpOnly: true,
		sameSite: 'lax',
		secure: config.nodeEnv === 'production',
		maxAge: 24 * 60 * 60 * 1000
	}
}))
app.use(assignCsrfToken)
app.use(verifyCsrfToken)

const authLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 10,
	standardHeaders: 'draft-8',
	legacyHeaders: false,
	message: 'Terlalu banyak percobaan. Coba lagi nanti.'
})

function renderError(res, status, message) {
	return res.status(status).render('error', {
		title: status === 404 ? 'Halaman tidak ditemukan' : 'Terjadi kesalahan',
		message
	})
}

function regenerateSession(req) {
	return new Promise((resolve, reject) => {
		req.session.regenerate(error => error ? reject(error) : resolve())
	})
}

function saveSession(req) {
	return new Promise((resolve, reject) => {
		req.session.save(error => error ? reject(error) : resolve())
	})
}

app.get('/', (req, res) => {
	res.redirect(req.session.user ? '/dashboard' : '/login')
})

app.get('/register', (req, res) => {
	if (req.session.user) return res.redirect('/dashboard')
	res.render('register', { title: 'Buat akun', error: null, form: {} })
})

app.post('/register', authLimiter, async (req, res, next) => {
	const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
	const tenantName = typeof req.body.tenantName === 'string' ? req.body.tenantName.trim() : ''
	const password = typeof req.body.password === 'string' ? req.body.password : ''

	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
		return res.status(400).render('register', {
			title: 'Buat akun', error: 'Masukkan alamat email yang valid.',
			form: { email, tenantName }
		})
	}
	if (tenantName.length < 2 || tenantName.length > 120) {
		return res.status(400).render('register', {
			title: 'Buat akun', error: 'Nama akun harus berisi 2 sampai 120 karakter.',
			form: { email, tenantName }
		})
	}
	if (password.length < 12 || password.length > 72) {
		return res.status(400).render('register', {
			title: 'Buat akun', error: 'Kata sandi harus berisi 12 sampai 72 karakter.',
			form: { email, tenantName }
		})
	}

	const connection = await pool.getConnection()
	try {
		await connection.beginTransaction()
		const [tenantResult] = await connection.execute(
			'INSERT INTO tenants (name) VALUES (?)', [tenantName]
		)
		const bcrypt = await import('bcryptjs')
		const passwordHash = await bcrypt.hash(password, 12)
		const [userResult] = await connection.execute(
			'INSERT INTO users (tenant_id, email, password_hash) VALUES (?, ?, ?)',
			[tenantResult.insertId, email, passwordHash]
		)
		await connection.commit()

		await regenerateSession(req)
		req.session.user = {
			id: userResult.insertId,
			tenantId: tenantResult.insertId,
			email,
			tenantName
		}
		await saveSession(req)
		return res.redirect('/dashboard')
	} catch (error) {
		await connection.rollback()
		if (error.code === 'ER_DUP_ENTRY') {
			return res.status(409).render('register', {
				title: 'Buat akun', error: 'Email tersebut sudah terdaftar.',
				form: { email, tenantName }
			})
		}
		return next(error)
	} finally {
		connection.release()
	}
})

app.get('/login', (req, res) => {
	if (req.session.user) return res.redirect('/dashboard')
	res.render('login', { title: 'Masuk', error: null, email: '' })
})

app.post('/login', authLimiter, async (req, res, next) => {
	const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : ''
	const password = typeof req.body.password === 'string' ? req.body.password : ''
	try {
		const [rows] = await pool.execute(
			`SELECT users.id, users.tenant_id, users.email, users.password_hash, tenants.name AS tenant_name
			 FROM users JOIN tenants ON tenants.id = users.tenant_id WHERE users.email = ?`,
			[email]
		)
		const bcrypt = await import('bcryptjs')
		const valid = rows.length > 0 && password.length <= 72 &&
			await bcrypt.compare(password, rows[0].password_hash)
		if (!valid) {
			return res.status(401).render('login', {
				title: 'Masuk', error: 'Email atau kata sandi tidak cocok.', email
			})
		}

		await regenerateSession(req)
		req.session.user = {
			id: rows[0].id,
			tenantId: rows[0].tenant_id,
			email: rows[0].email,
			tenantName: rows[0].tenant_name
		}
		await saveSession(req)
		return res.redirect('/dashboard')
	} catch (error) {
		return next(error)
	}
})

app.post('/logout', requireAuth, (req, res, next) => {
	req.session.destroy(error => {
		if (error) return next(error)
		res.clearCookie('portal.sid', {
			httpOnly: true,
			sameSite: 'lax',
			secure: config.nodeEnv === 'production'
		})
		res.redirect('/login')
	})
})

app.get('/dashboard', requireAuth, async (req, res, next) => {
	try {
		const [messages] = await pool.execute(
			'SELECT recipient, body, status, created_at FROM messages WHERE tenant_id = ? ORDER BY id DESC LIMIT 10',
			[req.session.user.tenantId]
		)
		res.render('dashboard', {
			title: 'Dashboard',
			messages,
			notice: typeof req.query.notice === 'string' ? req.query.notice : ''
		})
	} catch (error) {
		next(error)
	}
})

app.get('/api/whatsapp/status', requireAuth, (req, res) => {
	res.set('Cache-Control', 'no-store')
	res.json(getConnectionStatus(req.session.user.tenantId))
})

app.post('/whatsapp/connect', requireAuth, async (req, res, next) => {
	try {
		await connectTenant(req.session.user.tenantId)
		res.redirect('/dashboard?notice=Koneksi+WhatsApp+dimulai.')
	} catch (error) {
		next(error)
	}
})

app.post('/whatsapp/disconnect', requireAuth, async (req, res, next) => {
	try {
		await disconnectTenant(req.session.user.tenantId)
		res.redirect('/dashboard?notice=Koneksi+WhatsApp+diputus.')
	} catch (error) {
		next(error)
	}
})

const messageLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 5,
	standardHeaders: 'draft-8',
	legacyHeaders: false,
	message: 'Batas pengiriman tercapai. Tunggu sebentar sebelum mencoba lagi.'
})

app.post('/messages', requireAuth, messageLimiter, async (req, res, next) => {
	const recipient = normalizePhoneNumber(req.body.recipient)
	const body = validateMessage(req.body.body)
	if (!recipient || !body) {
		return res.status(400).redirect('/dashboard?notice=Periksa+nomor+dan+isi+pesan.')
	}

	const tenantId = req.session.user.tenantId
	let sendError = null
	try {
		await sendTenantMessage(tenantId, recipient, body)
	} catch (error) {
		sendError = error
		console.error('[messages] WhatsApp send failed', error.message)
	}

	try {
		await pool.execute(
			'INSERT INTO messages (tenant_id, recipient, body, status) VALUES (?, ?, ?, ?)',
			[tenantId, recipient, body, sendError ? 'failed' : 'sent']
		)
	} catch (error) {
		if (!sendError) {
			console.error('[messages] WhatsApp accepted message but history could not be saved', error)
			return res.status(503).render('error', {
				title: 'Pesan terkirim, riwayat tidak tersedia',
				message: 'Pesan telah diteruskan ke WhatsApp, tetapi tidak dapat dicatat di riwayat. Periksa WhatsApp sebelum mengirim ulang.'
			})
		}
		return next(error)
	}

	const notice = sendError
		? 'Pesan+gagal+dikirim.+Periksa+koneksi+WhatsApp.'
		: 'Pesan+berhasil+dikirim.'
	return res.redirect(`/dashboard?notice=${notice}`)
})

app.use((req, res) => renderError(res, 404, 'Alamat halaman tidak tersedia.'))

app.use((error, req, res, next) => {
	console.error('[http] Request failed', error)
	if (res.headersSent) return next(error)
	return renderError(res, 500, 'Permintaan tidak dapat diproses saat ini.')
})

export default app
