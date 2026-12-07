export async function copyText(text: string): Promise<boolean> {
  const hasDoc = typeof document !== 'undefined'
  const hasNav = typeof navigator !== 'undefined'

  if (hasNav && navigator.clipboard?.writeText && (!hasDoc || document.hasFocus())) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // ignore and fall back to execCommand
    }
  }

  if (!hasDoc || !document.body || typeof document.execCommand !== 'function') {
    return false
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0'

  try {
    document.body.appendChild(textarea)
    textarea.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}
