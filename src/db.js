import { readFile } from 'node:fs/promises'
import mysql from 'mysql2/promise'
import { config } from './config.js'

export const pool = mysql.createPool(config.database)

const legacyForeignKeys = [
	['users', 'users_tenant_fk'],
	['whatsapp_auth', 'whatsapp_auth_tenant_fk']
]

export async function ensureDatabaseReady() {
	try {
		await pool.query('SELECT 1')
	} catch (error) {
		if (error.code !== 'ER_BAD_DB_ERROR') throw error

		const connection = await mysql.createConnection({
			host: config.database.host,
			port: config.database.port,
			user: config.database.user,
			password: config.database.password
		})

		try {
			await connection.query(
				'CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
				[config.database.database]
			)
		} finally {
			await connection.end()
		}

		await pool.query('SELECT 1')
	}

	const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8')
	for (const statement of schema.split(';').map((part) => part.trim()).filter(Boolean)) {
		await pool.query(statement)
	}

	const [openingMessageColumn] = await pool.execute(
		`SELECT COLUMN_NAME FROM information_schema.COLUMNS
		 WHERE TABLE_SCHEMA = DATABASE()
		 AND TABLE_NAME = 'auto_reply_flows'
		 AND COLUMN_NAME = 'opening_message'`
	)
	if (openingMessageColumn.length === 0) {
		await pool.query(
			"ALTER TABLE auto_reply_flows ADD COLUMN opening_message VARCHAR(4096) NOT NULL DEFAULT ''"
		)
	}

	await pool.query('DROP TABLE IF EXISTS messages')
	await pool.query('DROP TABLE IF EXISTS auto_reply_sessions')

	for (const [table, constraint] of legacyForeignKeys) {
		const [rows] = await pool.execute(
			`SELECT CONSTRAINT_NAME
			 FROM information_schema.REFERENTIAL_CONSTRAINTS
			 WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
			[table, constraint]
		)
		if (rows.length > 0) {
			await pool.query('ALTER TABLE ?? DROP FOREIGN KEY ??', [table, constraint])
		}
	}
}
