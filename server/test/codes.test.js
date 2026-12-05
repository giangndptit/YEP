import { describe, it, expect } from 'vitest'
import { normalizeCode, isValidCode, parseWhitelist, BALL_CHARS } from '../src/codes.js'

describe('codes', () => {
  it('normalizeCode trims and lowercases', () => {
    expect(normalizeCode('  ND.Giang1 ')).toBe('nd.giang1')
  })

  it('isValidCode validates charset and length', () => {
    expect(isValidCode('nd.giang1')).toBe(true)
    expect(isValidCode('nd giang')).toBe(false)
    expect(isValidCode('a'.repeat(50))).toBe(true)
    expect(isValidCode('a'.repeat(51))).toBe(false)
    expect(isValidCode('')).toBe(false)
    expect(isValidCode('dung_pt1')).toBe(false)
  })

  it('parseWhitelist dedupes and reports invalid lines', () => {
    expect(parseWhitelist('nd.giang1\n\nHM.Trang\r\nhm.trang\nbad code\n')).toEqual({
      codes: ['nd.giang1', 'hm.trang'],
      errors: [{ line: 5, value: 'bad code' }],
    })
  })

  it('BALL_CHARS has 37 chars', () => {
    expect(BALL_CHARS).toHaveLength(37)
  })
})
