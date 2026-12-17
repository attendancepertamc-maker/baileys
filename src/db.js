import { readFile } from 'node:fs/promises'
import mysql from 'mysql2/promise'
import { config } from './config.js'

export const pool = mysql.createPool(config.database)

const legacyForeignKeys = [
	['users', 'users_tenant_fk'],
	['whatsapp_auth', 'whatsapp_auth_tenant_fk']
]

const automationFlowColumnMigrations = [
	{
		name: 'exit_keyword',
		add: 'ALTER TABLE auto_reply_flows ADD COLUMN exit_keyword VARCHAR(100) NULL',
		backfill: "UPDATE auto_reply_flows SET exit_keyword = 'keluar' WHERE exit_keyword IS NULL",
		modify: "ALTER TABLE auto_reply_flows MODIFY COLUMN exit_keyword VARCHAR(100) NOT NULL DEFAULT 'keluar'"
	},
	{
		name: 'exit_message',
		add: 'ALTER TABLE auto_reply_flows ADD COLUMN exit_message TEXT NULL',
		backfill: "UPDATE auto_reply_flows SET exit_message = 'Baik, menu ditutup.' WHERE exit_message IS NULL",
		modify: 'ALTER TABLE auto_reply_flows MODIFY COLUMN exit_message TEXT NOT NULL'
	}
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

	const [automationFlowColumns] = await pool.execute(
		`SELECT COLUMN_NAME, IS_NULLABLE FROM information_schema.COLUMNS
		 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'auto_reply_flows'`
	)
	const existingAutomationFlowColumns = new Map(
		automationFlowColumns.map(column => [column.COLUMN_NAME, column.IS_NULLABLE])
	)
	for (const migration of automationFlowColumnMigrations) {
		const nullable = existingAutomationFlowColumns.get(migration.name)
		if (nullable === undefined) {
			await pool.query(migration.add)
		}
		if (nullable === undefined || nullable === 'YES') {
			await pool.query(migration.backfill)
			await pool.query(migration.modify)
		}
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
