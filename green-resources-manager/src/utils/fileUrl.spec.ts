import { describe, it, expect } from 'vitest'
import { toArchiveUrl, toFileUrl } from './fileUrl'

/**
 * 路径里带 # 的文件夹（例如「#(合集)」）曾让漫画阅读器只显示占位图：
 * 直接拼 file:/// 时 # 后面被当成 URL 片段切掉，图片读不到，控制台也不报错。
 */
describe('toFileUrl', () => {
  it('普通 Windows 路径转成 file:// 地址', () => {
    expect(toFileUrl('E:\\本子和画集\\测试\\001.jpg')).toBe(
      'file:///E:/%E6%9C%AC%E5%AD%90%E5%92%8C%E7%94%BB%E9%9B%86/%E6%B5%8B%E8%AF%95/001.jpg'
    )
  })

  it('路径里的 # 被编码，不会再被当成 URL 片段', () => {
    const url = toFileUrl('E:\\本子和画集\\#(合集)\\【合集】测试\\001.jpg')
    const parsed = new URL(url)
    expect(parsed.hash).toBe('')
    expect(parsed.search).toBe('')
    expect(decodeURIComponent(parsed.pathname)).toBe('/E:/本子和画集/#(合集)/【合集】测试/001.jpg')
  })

  it('路径里的 ? 和 % 也被编码', () => {
    const url = toFileUrl('D:\\100%完成\\第1?话\\a.jpg')
    const parsed = new URL(url)
    expect(parsed.search).toBe('')
    expect(decodeURIComponent(parsed.pathname)).toBe('/D:/100%完成/第1?话/a.jpg')
  })

  it('已经是地址或页面相对路径的原样返回', () => {
    expect(toFileUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg')
    expect(toFileUrl('archive:///E:/a.cbz#1.jpg')).toBe('archive:///E:/a.cbz#1.jpg')
    expect(toFileUrl('file:///E:/a.jpg')).toBe('file:///E:/a.jpg')
    expect(toFileUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA')
    expect(toFileUrl('./default-image.png')).toBe('./default-image.png')
  })

  it('对已经转好的地址再转一次结果不变', () => {
    const once = toFileUrl('E:\\本子和画集\\#(合集)\\001.jpg')
    expect(toFileUrl(once)).toBe(once)
  })

  it('空路径返回空字符串', () => {
    expect(toFileUrl('')).toBe('')
    expect(toFileUrl('   ')).toBe('')
    expect(toFileUrl(null)).toBe('')
  })

  it('网络共享路径把服务器名放在 file:// 后面', () => {
    expect(toFileUrl('\\\\NAS\\漫画\\#1\\a.jpg')).toBe('file://NAS/%E6%BC%AB%E7%94%BB/%231/a.jpg')
  })
})

describe('toArchiveUrl', () => {
  it('压缩包路径和条目名分别编码，再用 URL 解析能还原', () => {
    const url = toArchiveUrl('E:\\本子和画集\\#(合集)\\合集.cbz', '第1话/01 #封面.jpg')
    expect(url.startsWith('archive:///')).toBe(true)
    const parsed = new URL(url)
    expect(decodeURIComponent(parsed.pathname)).toBe('/E:/本子和画集/#(合集)/合集.cbz')
    expect(decodeURIComponent(parsed.hash.slice(1))).toBe('第1话/01 #封面.jpg')
  })

  it('空压缩包路径返回空字符串', () => {
    expect(toArchiveUrl('', '1.jpg')).toBe('')
  })
})