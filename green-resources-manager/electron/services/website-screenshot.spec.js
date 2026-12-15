import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import websiteScreenshot from './website-screenshot.js'

// 单测里不加载真正的 electron 和 sharp 依赖
vi.mock('../utils/cover-image', () => ({ shrinkCoverImage: () => null }))

const { normalizeWebsiteUrl, saveScreenshotCover } = websiteScreenshot

describe('website-screenshot helpers', () => {
  const tempDirs = []
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
    }
  })

  it('normalizes urls and rejects non-http schemes', () => {
    expect(normalizeWebsiteUrl('https://example.com')).toBe('https://example.com/')
    expect(normalizeWebsiteUrl('  https://example.com/a?b=1  ')).toBe('https://example.com/a?b=1')
    expect(normalizeWebsiteUrl('example.com')).toBe('https://example.com/')
    expect(normalizeWebsiteUrl('http://example.com')).toBe('http://example.com/')
    expect(normalizeWebsiteUrl('')).toBeNull()
    expect(normalizeWebsiteUrl(null)).toBeNull()
    expect(normalizeWebsiteUrl('   ')).toBeNull()
    expect(normalizeWebsiteUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeWebsiteUrl('file:///C:/Windows/win.ini')).toBeNull()
    expect(normalizeWebsiteUrl('chrome://settings')).toBeNull()
    expect(normalizeWebsiteUrl('http://')).toBeNull()
  })

  it('saves screenshot as Website/Covers/<id>_<timestamp>.png and returns relative path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'website-shot-'))
    tempDirs.push(dir)
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const coverPath = saveScreenshotCover(fakePng, dir, '123')
    expect(coverPath).toMatch(/^Website\/Covers\/123_\d+\.png$/)
    const full = path.join(dir, coverPath.split('/').join(path.sep))
    expect(fs.existsSync(full)).toBe(true)
    expect(fs.readFileSync(full).equals(fakePng)).toBe(true)
  })

  it('sanitizes resource ids and rejects missing inputs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'website-shot-'))
    tempDirs.push(dir)
    const coverPath = saveScreenshotCover(Buffer.from('x'), dir, 'a/b:c')
    expect(coverPath.startsWith('Website/Covers/a_b_c_')).toBe(true)
    expect(() => saveScreenshotCover(Buffer.alloc(0), dir, '1')).toThrow()
    expect(() => saveScreenshotCover(Buffer.from('x'), '', '1')).toThrow()
    expect(() => saveScreenshotCover(Buffer.from('x'), dir, '')).toThrow()
  })
})