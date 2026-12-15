import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { Website } from '../configs/resources/website'

vi.mock('../locales/lt', () => ({ lt: (s: string) => s, lf: (s: string) => s }))

describe('website cover field', () => {
  it('Website saves and reloads coverPath', () => {
    const website = new Website()
    website.coverPath.value = 'Website/Covers/w1_1.png'
    expect(website.getSaveData().coverPath).toBe('Website/Covers/w1_1.png')

    const loaded = Website.fromJSON({
      id: 'w1',
      name: '示例网站',
      resourcePath: 'https://example.com',
      coverPath: 'Website/Covers/w1_1.png'
    })
    expect(loaded.coverPath.value).toBe('Website/Covers/w1_1.png')
    expect(loaded.retainedFields.coverPath).toBeUndefined()
  })

  it('edit dialog shows website cover field with custom cover upload only', async () => {
    const { default: ResourcesEditDialog } = await import('../components/ResourcesEditDialog.vue')
    const wrapper = mount(ResourcesEditDialog as any, {
      props: {
        visible: true,
        mode: 'edit',
        resourceClass: Website,
        enabledFieldKeys: undefined,
        pageFieldDefs: [],
        resourceData: { id: 'w1', name: '示例网站', resourcePath: 'https://example.com', coverPath: '' },
        isElectronEnvironment: false
      },
      global: {
        mocks: { $lt: (s: string) => s, $lf: (s: string) => s },
        stubs: { TagSelectionPanel: true, FunInput: { template: '<input />' }, FunSelect: true, FunTagInput: true, FunTextarea: true }
      }
    })
    const labels = wrapper.findAll('label.form-label').map(l => l.text())
    const buttons = wrapper.findAll('button').map(b => b.text())
    expect(labels).toContain('网站封面')
    expect(buttons.some(b => b.includes('选择自定义封面'))).toBe(true)
    expect(buttons.some(b => b.includes('清除封面'))).toBe(true)
    expect(buttons.some(b => b.includes('使用应用图标作为封面'))).toBe(false)
    expect(buttons.some(b => b.includes('选择第一张封面'))).toBe(false)
    expect(buttons.some(b => b.includes('使用截图作为封面'))).toBe(false)
  })
})