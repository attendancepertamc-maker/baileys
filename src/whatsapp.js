import {
	BufferJSON,
	DisconnectReason,
	initAuthCreds,
	normalizeMessageContent
} from '@whiskeysockets/baileys'
import pino from 'pino'
import QRCode from 'qrcode'
import { pool } from './db.js'
import { config } from './config.js'
import { decryptJson, encryptJson } from './security.js'
import { handleIncomingAutoReply } from './auto-reply.js'
import { isPrivateChatJid } from './auto-reply-flow.js'

const connections = new Map()
const log = (message, error) => console.error(
	`[whatsapp] ${message}`,
	error
		? {
			error: error.message,
			statusCode: error.output?.statusCode,
			reason: error.data?.reason,
			code: error.data?.code,
			text: error.data?.text
		}
		: ''
)

function createAuthState(storedState, tenantId) {
	const state = storedState || { creds: initAuthCreds(), keys: {} }
	let saveQueue = Promise.resolve()

	const persist = () => {
		const serialized = JSON.stringify(state, BufferJSON.replacer)
		const currentSave = saveQueue.then(async () => {
			const encrypted = encryptJson(
				serialized,
				config.authEncryptionKey,
				`tenant:${tenantId}`
			)
			await pool.execute(
				`INSERT INTO whatsapp_auth (tenant_id, encrypted_state)
				 VALUES (?, ?)
				 ON DUPLICATE KEY UPDATE encrypted_state = VALUES(encrypted_state), connection_enabled = TRUE`,
				[tenantId, encrypted]
			)
		})
		saveQueue = currentSave.catch(() => {})
		return currentSave
	}

	const keys = {
		get: async (type, ids) => {
			const result = {}
			for (const id of ids) {
				const value = state.keys[`${type}-${id}`]
				if (value !== undefined) result[id] = value
			}
			return result
		},
		set: async data => {
			for (const [type, entries] of Object.entries(data)) {
				for (const [id, value] of Object.entries(entries)) {
					const key = `${type}-${id}`
					if (value === null || value === undefined) {
						delete state.keys[key]
					} else {
						state.keys[key] = value
					}
				}
			}
			await persist()
		}
	}

	return {
		state: { creds: state.creds, keys },
		saveCreds: persist
	}
}

async function loadStoredState(tenantId) {
	const [rows] = await pool.execute(
		'SELECT encrypted_state FROM whatsapp_auth WHERE tenant_id = ?',
		[tenantId]
	)
	if (rows.length === 0) return null
	const serialized = decryptJson(
		rows[0].encrypted_state,
		config.authEncryptionKey,
		`tenant:${tenantId}`
	)
	return JSON.parse(serialized, BufferJSON.reviver)
}

export function getConnectionStatus(tenantId) {
	const connection = connections.get(String(tenantId))
	if (!connection) {
		return { status: 'disconnected', qr: null, phone: null, error: null }
	}
	return {
		status: connection.status,
		qr: connection.qr,
		phone: connection.phone,
		error: connection.error
	}
}

export async function connectTenant(tenantId) {
	const id = String(tenantId)
	const current = connections.get(id)
	if (current && ['connecting', 'connected'].includes(current.status)) return

	console.info(`[whatsapp] Starting connection for tenant ${id}`)
	const entry = {
		status: 'connecting', qr: null, phone: null, error: null, socket: null, closed: false
	}
	connections.set(id, entry)

	try {
		const { default: makeWASocket } = await import('@whiskeysockets/baileys')
		const storedState = await loadStoredState(tenantId)
		if (storedState) {
			await pool.execute(
				'UPDATE whatsapp_auth SET connection_enabled = TRUE WHERE tenant_id = ?',
				[tenantId]
			)
		}
		const { state, saveCreds } = createAuthState(storedState, tenantId)
		const socket = makeWASocket({
			auth: state,
			logger: pino({ level: 'silent' }),
			printQRInTerminal: false,
			markOnlineOnConnect: false
		})
		entry.socket = socket

		socket.ev.on('creds.update', () => {
			if (connections.get(id) !== entry) return
			saveCreds().catch(error => log('Failed to persist credentials', error))
		})

		socket.ev.on('messages.upsert', ({ messages, type }) => {
			if (connections.get(id) !== entry || entry.closed || type !== 'notify') return

			for (const message of messages || []) {
				const senderJid = message.key?.remoteJid
				if (message.key?.fromMe || !isPrivateChatJid(senderJid)) continue

				const content = normalizeMessageContent(message.message)
				const text = content?.conversation ?? content?.extendedTextMessage?.text
				if (typeof text !== 'string' || !text.trim()) continue

				handleIncomingAutoReply(
					tenantId,
					senderJid,
					text,
					reply => socket.sendMessage(senderJid, { text: reply })
				).catch(error => log(`Failed to process automatic reply for tenant ${id}`, error))
			}
		})

		socket.ev.on('connection.update', async update => {
			if (connections.get(id) !== entry || entry.closed) return

			if (update.qr) {
				console.info(`[whatsapp] QR received for tenant ${id}`)
				try {
					entry.qr = await QRCode.toDataURL(update.qr)
					entry.status = 'waiting_for_qr'
				} catch (error) {
					entry.status = 'error'
					entry.error = 'QR tidak dapat dibuat.'
					log('Failed to generate QR code', error)
				}
			}

			if (update.connection === 'open') {
				entry.status = 'connected'
				entry.qr = null
				entry.phone = socket.user?.id?.split(':')[0] || null
				entry.error = null
			}

			if (update.connection === 'close') {
				const disconnectError = update.lastDisconnect?.error
				const statusCode = disconnectError?.output?.statusCode
				log(`Connection closed for tenant ${id}`, disconnectError)
				entry.qr = null
				entry.socket = null
				entry.closed = true
				entry.error = 'Koneksi terputus. Coba hubungkan kembali.'

				if (statusCode === DisconnectReason.restartRequired) {
					entry.status = 'connecting'
					entry.error = null
					try {
						await saveCreds()
						if (connections.get(id) === entry) {
							entry.status = 'disconnected'
							await connectTenant(tenantId)
						}
					} catch (error) {
						log(`Failed to restart connection for tenant ${id}`, error)
						entry.status = 'error'
						entry.error = 'Koneksi WhatsApp gagal dilanjutkan. Klik Hubungkan untuk mencoba lagi.'
						if (!connections.has(id)) connections.set(id, entry)
					}
					return
				}

				entry.status = 'disconnected'
				if (statusCode === DisconnectReason.loggedOut) {
					try {
						await pool.execute('DELETE FROM whatsapp_auth WHERE tenant_id = ?', [tenantId])
						entry.error = 'Sesi WhatsApp ditolak dan dihapus. Klik Hubungkan untuk mendapatkan QR baru.'
					} catch (error) {
						log(`Failed to clear logged-out session for tenant ${id}`, error)
						entry.error = 'Sesi WhatsApp ditolak, tetapi sesi lama gagal dihapus. Periksa log server.'
					}
				}
			}
		})
	} catch (error) {
		connections.delete(id)
		log(`Failed to connect tenant ${id}`, error)
		throw new Error('Tidak dapat memulai koneksi WhatsApp.')
	}
}

export async function disconnectTenant(tenantId, preserveEnabled = false) {
	const id = String(tenantId)
	const entry = connections.get(id)
	if (!preserveEnabled) {
		await pool.execute(
			'UPDATE whatsapp_auth SET connection_enabled = FALSE WHERE tenant_id = ?',
			[tenantId]
		)
	}
	if (!entry) return

	connections.delete(id)
	entry.status = 'disconnected'
	entry.qr = null
	if (entry.socket) {
		entry.socket.end(undefined)
	}
}

export async function sendTenantMessage(tenantId, phone, body) {
	const entry = connections.get(String(tenantId))
	if (!entry || entry.status !== 'connected' || !entry.socket) {
		throw new Error('WhatsApp belum terhubung.')
	}
	await entry.socket.sendMessage(`${phone}@s.whatsapp.net`, { text: body })
}

export async function restoreTenantConnections() {
	const [rows] = await pool.query(
		'SELECT tenant_id FROM whatsapp_auth WHERE connection_enabled = TRUE'
	)
	for (const row of rows) {
		connectTenant(row.tenant_id).catch(error => {
			log(`Failed to restore tenant ${row.tenant_id}`, error)
		})
	}
}

export async function shutdownWhatsAppConnections() {
	await Promise.all(
		[...connections.keys()].map(tenantId => disconnectTenant(tenantId, true))
	)
}
