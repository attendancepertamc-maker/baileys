const statusElement = document.querySelector('#connection-status')

async function refreshConnectionStatus() {
	if (!statusElement) return

	try {
		const response = await fetch('/api/whatsapp/status', {
			headers: { Accept: 'application/json' },
			cache: 'no-store'
		})
		if (!response.ok) throw new Error('Status tidak tersedia')
		const connection = await response.json()
		const labels = {
			disconnected: 'Terputus',
			connecting: 'Menghubungkan',
			waiting_for_qr: 'Menunggu QR',
			connected: 'Terhubung',
			error: 'Error'
		}
		statusElement.textContent = labels[connection.status] || 'Tidak diketahui'
		statusElement.dataset.status = connection.status

		const detail = document.querySelector('#connection-detail')
		const qrContainer = document.querySelector('#qr-container')
		const qrImage = document.querySelector('#connection-qr')
		if (connection.status === 'connected') {
			detail.textContent = connection.phone
				? `Terhubung ke nomor +${connection.phone}.`
				: 'WhatsApp terhubung.'
		} else if (connection.error) {
			detail.textContent = connection.error
		} else {
			detail.textContent = 'Satu koneksi WhatsApp tersedia untuk workspace ini.'
		}

		if (connection.qr) {
			qrImage.src = connection.qr
			qrContainer.hidden = false
		} else {
			qrImage.removeAttribute('src')
			qrContainer.hidden = true
		}
	} catch {
		statusElement.textContent = 'Tidak tersedia'
		statusElement.dataset.status = 'error'
		document.querySelector('#connection-detail').textContent =
			'Status koneksi tidak dapat dimuat. Muat ulang halaman untuk mencoba kembali.'
	}
}

if (statusElement) {
	refreshConnectionStatus()
	window.setInterval(refreshConnectionStatus, 3000)
}

const apiKeyForm = document.querySelector('#api-key-form')
if (apiKeyForm) {
	const feedback = document.querySelector('#api-key-feedback')
	const reveal = document.querySelector('#api-key-reveal')
	const apiKeyValue = document.querySelector('#api-key-value')
	const keyList = document.querySelector('#api-key-list')
	const csrfToken = document.querySelector('meta[name="csrf-token"]').content

	apiKeyForm.addEventListener('submit', async event => {
		event.preventDefault()
		if (!reveal.hidden) {
			feedback.textContent = 'Tutup atau salin key yang sedang ditampilkan sebelum membuat key lain.'
			feedback.hidden = false
			return
		}

		const submitButton = apiKeyForm.querySelector('button[type="submit"]')
		submitButton.disabled = true
		feedback.hidden = true

		try {
			const response = await fetch(apiKeyForm.action, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-CSRF-Token': csrfToken
				},
				body: JSON.stringify({ label: new FormData(apiKeyForm).get('label') })
			})
			const result = await response.json()
			if (!response.ok) throw new Error(result.error || 'API key tidak dapat dibuat.')

			apiKeyValue.textContent = result.apiKey
			reveal.hidden = false
			apiKeyForm.reset()
			document.querySelector('#api-key-empty')?.remove()

			const item = document.createElement('li')
			item.className = 'api-key-item'
			const details = document.createElement('div')
			details.className = 'api-key-details'
			const label = document.createElement('strong')
			label.textContent = result.label
			const prefix = document.createElement('code')
			prefix.textContent = `${result.keyPrefix}…`
			const created = document.createElement('small')
			created.textContent = 'Baru saja dibuat · Belum pernah digunakan'
			details.append(label, prefix, created)

			const revokeForm = document.createElement('form')
			revokeForm.method = 'post'
			revokeForm.action = `/dashboard/api-keys/${encodeURIComponent(result.id)}/revoke`
			const csrfInput = document.createElement('input')
			csrfInput.type = 'hidden'
			csrfInput.name = '_csrf'
			csrfInput.value = csrfToken
			const revokeButton = document.createElement('button')
			revokeButton.className = 'button button-secondary'
			revokeButton.type = 'submit'
			revokeButton.textContent = 'Cabut'
			revokeForm.append(csrfInput, revokeButton)
			item.append(details, revokeForm)
			keyList.prepend(item)
		} catch (error) {
			feedback.textContent = error.message
			feedback.hidden = false
		} finally {
			submitButton.disabled = false
		}
	})

	document.querySelector('#api-key-copy').addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(apiKeyValue.textContent)
			document.querySelector('#api-key-copy').textContent = 'Tersalin'
		} catch {
			feedback.textContent = 'Penyalinan otomatis gagal. Pilih dan salin key yang ditampilkan.'
			feedback.hidden = false
		}
	})

	document.querySelector('#api-key-dismiss').addEventListener('click', () => {
		apiKeyValue.textContent = ''
		reveal.hidden = true
		document.querySelector('#api-key-copy').textContent = 'Salin key'
	})
}
