import 'dotenv/config'

const required = ['SESSION_SECRET', 'AUTH_ENCRYPTION_KEY', 'DB_NAME', 'DB_USER']

for (const name of required) {
	if (!process.env[name]) {
		throw new Error(`Missing required environment variable: ${name}`)
	}
}

if (process.env.SESSION_SECRET.length < 32) {
	throw new Error('SESSION_SECRET must be at least 32 characters long')
}

if (!/^[\da-f]{64}$/i.test(process.env.AUTH_ENCRYPTION_KEY)) {
	throw new Error('AUTH_ENCRYPTION_KEY must be exactly 64 hexadecimal characters')
}

export const config = {
	port: Number(process.env.PORT || 3100),
	nodeEnv: process.env.NODE_ENV || 'development',
	appUrl: process.env.APP_URL || 'http://localhost:3100',
	sessionSecret: process.env.SESSION_SECRET,
	authEncryptionKey: Buffer.from(process.env.AUTH_ENCRYPTION_KEY, 'hex'),
	database: {
		host: process.env.DB_HOST || '127.0.0.1',
		port: Number(process.env.DB_PORT || 3306),
		user: process.env.DB_USER,
		password: process.env.DB_PASSWORD || '',
		database: process.env.DB_NAME,
		connectionLimit: 10,
		waitForConnections: true,
		queueLimit: 0
	}
}
