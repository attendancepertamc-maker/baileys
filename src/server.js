import app from './app.js'
import { config } from './config.js'
import { pool, assertDatabaseReady } from './db.js'
import { restoreTenantConnections, shutdownWhatsAppConnections } from './whatsapp.js'

await assertDatabaseReady()

const server = app.listen(config.port, async () => {
	console.log(`WhatsApp portal listening at ${config.appUrl}`)
	try {
		await restoreTenantConnections()
	} catch (error) {
		console.error('[startup] Failed to restore WhatsApp sessions', error)
	}
})

let shuttingDown = false
async function shutdown(signal) {
	if (shuttingDown) return
	shuttingDown = true
	console.log(`Received ${signal}; shutting down.`)
	server.close(async () => {
		try {
			await shutdownWhatsAppConnections()
			await pool.end()
			process.exit(0)
		} catch (error) {
			console.error('[shutdown] Cleanup failed', error)
			process.exit(1)
		}
	})
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
