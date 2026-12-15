import mysql from 'mysql2/promise'
import { config } from './config.js'

export const pool = mysql.createPool(config.database)

export async function assertDatabaseReady() {
	await pool.query('SELECT 1')
}
