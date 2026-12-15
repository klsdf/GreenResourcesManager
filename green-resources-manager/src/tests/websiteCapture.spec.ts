import { describe, it, expect } from 'vitest'
import {
  describeWebsiteCaptureError,
  websiteStatusText,
  WEBSITE_STATUS_OK,
  WEBSITE_STATUS_BROKEN
} from '../utils/websiteCapture'
import { Website } from '../configs/resources/website'

describe('websiteCapture helpers', () => {
  it('describes capture failures in readable Chinese', () => {
    expect(describeWebsiteCaptureError({ ok: false, reason: 'invalid-url' })).toBe('不是有效的网址')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'timeout' })).toBe('打开超时')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'http-error', errorCode: 404 })).toBe('网页返回错误（HTTP 404）')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'load-failed', errorCode: -105 })).toBe('找不到这个网址（域名无法解析）')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'load-failed', errorCode: -100 })).toBe('无法连接到这个网站')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'load-failed', errorCode: -9999, errorDesc: 'ERR_UNSAFE_PORT' })).toBe('ERR_UNSAFE_PORT')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'capture-failed' })).toBe('页面没能截出画面')
    expect(describeWebsiteCaptureError({ ok: false, reason: 'save-failed', errorDesc: '磁盘满了' })).toBe('磁盘满了')
    expect(describeWebsiteCaptureError(null)).toBe('网页打不开')
  })

  it('formats website status for detail panel', () => {
    expect(websiteStatusText(WEBSITE_STATUS_OK)).toBe('✅ 能打开')
    expect(websiteStatusText(WEBSITE_STATUS_BROKEN)).toBe('⚠️ 打不开')
    expect(websiteStatusText('')).toBe('未检测')
    expect(websiteStatusText(undefined)).toBe('未检测')
  })

  it('Website persists status fields and exposes capture actions', () => {
    const website = new Website()
    expect(website.getSaveData().websiteStatus).toBe('')
    expect(website.getSaveData().websiteCheckedAt).toBe('')

    const loaded = Website.fromJSON({
      id: 'w1',
      name: '示例网站',
      resourcePath: 'https://example.com',
      coverPath: 'Website/Covers/w1_1.jpg',
      websiteStatus: 'broken',
      websiteCheckedAt: '2026-12-16T08:00:00.000Z'
    })
    expect(loaded.websiteStatus.value).toBe('broken')
    expect(loaded.websiteCheckedAt.value).toBe('2026-12-16T08:00:00.000Z')
    expect(loaded.coverPath.value).toBe('Website/Covers/w1_1.jpg')
    expect(loaded.getSaveData().websiteStatus).toBe('broken')

    // 检测状态字段不出现在编辑对话框里
    expect((website.websiteStatus as any).editType).toBeFalsy()
    expect((website.websiteCheckedAt as any).editType).toBeFalsy()

    // 右键菜单和详情面板都有「截图并检测」
    expect(Website.contextMenuItems.some((item: any) => item.key === 'capture-website')).toBe(true)
    expect(Website.detailPanelConfig.actions.some((item: any) => item.key === 'capture-website')).toBe(true)
    expect(Website.detailPanelConfig.dataRecords.some((item: any) => item.field === 'websiteStatus')).toBe(true)
  })
})