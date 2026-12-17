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

const apiExampleTabs = document.querySelector('#api-example-tabs')
if (apiExampleTabs) {
	const tabs = Array.from(apiExampleTabs.querySelectorAll('[role="tab"]'))

	function selectApiExampleTab(selectedTab, moveFocus = false) {
		for (const tab of tabs) {
			const selected = tab === selectedTab
			tab.setAttribute('aria-selected', String(selected))
			tab.tabIndex = selected ? 0 : -1
			document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected
		}
		if (moveFocus) selectedTab.focus()
	}

	for (const [index, tab] of tabs.entries()) {
		tab.addEventListener('click', () => selectApiExampleTab(tab))
		tab.addEventListener('keydown', event => {
			let nextIndex
			if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
			else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length
			else if (event.key === 'Home') nextIndex = 0
			else if (event.key === 'End') nextIndex = tabs.length - 1
			else return

			event.preventDefault()
			selectApiExampleTab(tabs[nextIndex], true)
		})
	}
}

const automationForm = document.querySelector('#automation-form')
if (automationForm) {
	const automationInitial = JSON.parse(
		document.querySelector('#automation-initial').textContent
	)
	const automationEnabled = document.querySelector('#automation-enabled')
	const triggerMode = document.querySelector('#automation-trigger-mode')
	const triggerKeywordsField = document.querySelector('#automation-keywords-field')
	const triggerKeywordsInput = document.querySelector('#automation-trigger-keywords')
	const fallbackInput = document.querySelector('#automation-fallback')
	const exitKeywordInput = document.querySelector('#automation-exit-keyword')
	const exitMessageInput = document.querySelector('#automation-exit-message')
	const menuEditor = document.querySelector('#automation-menu-editor')
	const saveStatus = document.querySelector('#automation-save-status')
	const submitButton = automationForm.querySelector('button[type="submit"]')
	const csrfToken = automationForm.querySelector('input[name="_csrf"]').value
	let menu = automationInitial.menu

	automationEnabled.checked = automationInitial.enabled
	triggerMode.value = automationInitial.triggerMode
	triggerKeywordsInput.value = automationInitial.triggerKeywords.join('\n')
	fallbackInput.value = automationInitial.fallbackText
	exitKeywordInput.value = automationInitial.exitKeyword
	exitMessageInput.value = automationInitial.exitMessage

	function createNodeId() {
		return globalThis.crypto?.randomUUID?.() ||
			`menu-${Math.random().toString(36).slice(2, 12)}`
	}

	function createMenuNode() {
		return {
			id: createNodeId(),
			prompt: '',
			options: [{ label: '', reply: '' }]
		}
	}

	function makeLabel(text, control) {
		const label = document.createElement('label')
		label.append(document.createTextNode(text), control)
		return label
	}

	function makeTextarea(value, rows, onInput) {
		const textarea = document.createElement('textarea')
		textarea.rows = rows
		textarea.maxLength = 4096
		textarea.value = value || ''
		textarea.addEventListener('input', () => onInput(textarea.value))
		return textarea
	}

	function renderOption(option, node, depth, index) {
		const card = document.createElement('fieldset')
		card.className = 'automation-option'
		const legend = document.createElement('legend')
		legend.textContent = `Pilihan ${index + 1}`
		card.append(legend)

		const labelInput = document.createElement('input')
		labelInput.type = 'text'
		labelInput.maxLength = 200
		labelInput.value = option.label || ''
		labelInput.addEventListener('input', () => { option.label = labelInput.value })
		card.append(makeLabel('Label pilihan', labelInput))

		const actionSelect = document.createElement('select')
		const actions = [['reply', 'Kirim balasan akhir']]
		if (depth < 3) actions.push(['submenu', 'Buka submenu'])
		if (depth > 1) actions.push(['back', 'Kembali satu tingkat'])
		for (const [value, text] of actions) {
			const item = document.createElement('option')
			item.value = value
			item.textContent = text
			actionSelect.append(item)
		}
		actionSelect.value = option.back ? 'back' : option.next ? 'submenu' : 'reply'
		actionSelect.addEventListener('change', () => {
			if (actionSelect.value === 'submenu') {
				delete option.back
				delete option.reply
				option.next = option.next || createMenuNode()
			} else if (actionSelect.value === 'back') {
				delete option.next
				delete option.reply
				option.back = true
			} else {
				delete option.next
				delete option.back
				option.reply = option.reply || ''
			}
			renderMenuEditor()
		})
		card.append(makeLabel('Tindakan', actionSelect))

		if (option.back) {
			const backNote = document.createElement('small')
			backNote.textContent = `Saat dipilih, bot kembali ke menu tingkat ${depth - 1} dan menampilkan ulang pilihannya.`
			card.append(backNote)
		} else if (option.next) {
			card.append(renderMenuNode(option.next, depth + 1))
		} else {
			card.append(makeLabel(
				'Balasan akhir',
				makeTextarea(option.reply, 3, value => { option.reply = value })
			))
		}

		const removeButton = document.createElement('button')
		removeButton.type = 'button'
		removeButton.className = 'button button-secondary'
		removeButton.textContent = 'Hapus pilihan'
		removeButton.addEventListener('click', () => {
			node.options.splice(index, 1)
			renderMenuEditor()
		})
		card.append(removeButton)
		return card
	}

	function renderMenuNode(node, depth) {
		const fieldset = document.createElement('fieldset')
		fieldset.className = 'automation-menu-node'
		const legend = document.createElement('legend')
		legend.textContent = `Tingkat ${depth}`
		fieldset.append(legend)
		fieldset.append(makeLabel(
			'Pertanyaan menu',
			makeTextarea(node.prompt, 2, value => { node.prompt = value })
		))

		node.options.forEach((option, index) => {
			fieldset.append(renderOption(option, node, depth, index))
		})

		const addButton = document.createElement('button')
		addButton.type = 'button'
		addButton.className = 'button button-secondary'
		addButton.textContent = 'Tambah pilihan'
		addButton.addEventListener('click', () => {
			node.options.push({ label: '', reply: '' })
			renderMenuEditor()
		})
		fieldset.append(addButton)
		return fieldset
	}

	function renderMenuEditor() {
		menuEditor.replaceChildren(renderMenuNode(menu, 1))
		triggerKeywordsField.hidden = triggerMode.value !== 'keywords'
	}

	triggerMode.addEventListener('change', renderMenuEditor)
	renderMenuEditor()

	automationForm.addEventListener('submit', async event => {
		event.preventDefault()
		submitButton.disabled = true
		saveStatus.textContent = 'Menyimpan...'

		try {
			const response = await fetch('/dashboard/automation', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-CSRF-Token': csrfToken
				},
				body: JSON.stringify({
					enabled: automationEnabled.checked,
					triggerMode: triggerMode.value,
					triggerKeywords: triggerKeywordsInput.value
						.split(/\r?\n/)
						.map(keyword => keyword.trim())
						.filter(Boolean),
					fallbackText: fallbackInput.value,
					exitKeyword: exitKeywordInput.value,
					exitMessage: exitMessageInput.value,
					menu
				})
			})
			const result = await response.json()
			if (!response.ok) throw new Error(result.error || 'Automasi tidak dapat disimpan.')

			menu = result.automation.menu
			exitKeywordInput.value = result.automation.exitKeyword
			exitMessageInput.value = result.automation.exitMessage
			saveStatus.textContent = 'Automasi berhasil disimpan.'
			renderMenuEditor()
		} catch (error) {
			saveStatus.textContent = error.message
		} finally {
			submitButton.disabled = false
		}
	})
}
