export const BALL_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789.'

const CODE_RE = /^[a-z0-9.]{1,50}$/

export function normalizeCode(raw) {
  return String(raw).trim().toLowerCase()
}

export function isValidCode(code) {
  return CODE_RE.test(code)
}

export function parseWhitelist(text) {
  const codes = []
  const errors = []
  const seen = new Set()
  text.split(/\r?\n/).forEach((line, i) => {
    const code = normalizeCode(line)
    if (code === '') return
    if (!isValidCode(code)) {
      errors.push({ line: i + 1, value: code })
      return
    }
    if (seen.has(code)) return
    seen.add(code)
    codes.push(code)
  })
  return { codes, errors }
}
