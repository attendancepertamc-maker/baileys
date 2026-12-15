const passwordInput = document.querySelector('#password')
const formAlert = document.querySelector('#form-alert')

passwordInput.addEventListener('input', () => {
	if (formAlert.dataset.serverError === 'true') return

	const tooShort = passwordInput.value.length > 0 && passwordInput.value.length < 8
	formAlert.textContent = tooShort ? 'Kata sandi harus berisi minimal 8 karakter.' : ''
	formAlert.hidden = !tooShort
	passwordInput.setAttribute('aria-invalid', String(tooShort))
})
