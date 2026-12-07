import browser from 'webextension-polyfill'

export function getMessage(
  key: string,
  substitutions?: string | string[],
  fallback?: string
): string {
  try {
    const message = browser.i18n?.getMessage?.(key, substitutions)
    if (message) return message
  } catch {
    // ignore outside extension contexts
  }
  return fallback ?? key
}
