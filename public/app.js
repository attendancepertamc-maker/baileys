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
