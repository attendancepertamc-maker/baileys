import session from 'express-session'
import { pool } from './db.js'

export class MySQLSessionStore extends session.Store {
	async get(sessionId, callback) {
		try {
			const [rows] = await pool.execute(
				'SELECT expires, data FROM web_sessions WHERE session_id = ?',
				[sessionId]
			)
			if (rows.length === 0) return callback(null, null)
			if (Number(rows[0].expires) <= Date.now()) {
				await this.destroy(sessionId, callback)
				return
			}
			return callback(null, JSON.parse(rows[0].data))
		} catch (error) {
			return callback(error)
		}
	}

	async set(sessionId, sessionData, callback = () => {}) {
		try {
			const expires = sessionData.cookie?.expires
				? new Date(sessionData.cookie.expires).getTime()
				: Date.now() + 24 * 60 * 60 * 1000
			await pool.execute(
				`INSERT INTO web_sessions (session_id, expires, data)
				 VALUES (?, ?, ?)
				 ON DUPLICATE KEY UPDATE expires = VALUES(expires), data = VALUES(data)`,
				[sessionId, expires, JSON.stringify(sessionData)]
			)
			callback(null)
		} catch (error) {
			callback(error)
		}
	}

	async destroy(sessionId, callback = () => {}) {
		try {
			await pool.execute('DELETE FROM web_sessions WHERE session_id = ?', [sessionId])
			callback(null)
		} catch (error) {
			callback(error)
		}
	}

	async touch(sessionId, sessionData, callback = () => {}) {
		try {
			const expires = sessionData.cookie?.expires
				? new Date(sessionData.cookie.expires).getTime()
				: Date.now() + 24 * 60 * 60 * 1000
			await pool.execute(
				'UPDATE web_sessions SET expires = ? WHERE session_id = ?',
				[expires, sessionId]
			)
			callback(null)
		} catch (error) {
			callback(error)
		}
	}
}
