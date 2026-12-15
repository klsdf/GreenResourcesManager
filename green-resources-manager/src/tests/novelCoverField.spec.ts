import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import fs from 'node:fs'
import path from 'node:path'
import { Novel } from '../configs/resources/novel'
import { defsForPage } from '../configs/pages/pageFieldSchema'
import { collectFieldCatalog } from '../configs/resources/resourceKindCatalog'

vi.mock('../locales/lt', () => ({ lt: (s: string) => s, lf: (s: string) => s }))

const novelConfig = JSON.parse(fs.readFileSync(path.resolve('configs/pages/novelPage.json'), 'utf8'))
const defs = defsForPage(novelConfig.pageFields, novelConfig.pageFieldDefs, collectFieldCatalog())

describe('novel cover field', () => {
  it('edit dialog shows novel cover field with custom cover upload', async () => {
    const { default: ResourcesEditDialog } = await import('../components/ResourcesEditDialog.vue')
    const wrapper = mount(ResourcesEditDialog as any, {
      props: {
        visible: true,
        mode: 'edit',
        resourceClass: Novel,
        enabledFieldKeys: novelConfig.pageFields,
        pageFieldDefs: defs,
        resourceData: { id: 'abc', name: 'n', coverPath: '' },
        isElectronEnvironment: false
      },
      global: {
        mocks: { $lt: (s: string) => s, $lf: (s: string) => s },
        stubs: { TagSelectionPanel: true, FunInput: { template: '<input />' }, FunSelect: true, FunTagInput: true, FunTextarea: true }
      }
    })
    const labels = wrapper.findAll('label.form-label').map(l => l.text())
    console.log('NOVEL LABELS:', JSON.stringify(labels))
    const buttons = wrapper.findAll('button').map(b => b.text())
    console.log('NOVEL BUTTONS:', JSON.stringify(buttons))
    expect(labels).toContain('小说封面')
    expect(buttons.some(b => b.includes('选择自定义封面'))).toBe(true)
    expect(buttons.some(b => b.includes('使用应用图标作为封面'))).toBe(false)
  })

  it('page config editor offers cover as a field type', async () => {
    ;(globalThis as any).window.electronAPI = {
      readJsonFile: async (p: string) => {
        if (p === 'configs/pages/pageOrder.json') return { success: true, data: [{ fileName: 'novelPage.json', order: 1, isDefault: true }] }
        return { success: true, data: novelConfig }
      },
      writeJsonFile: async () => ({ success: true }),
      deleteFile: async () => ({ success: true })
    }
    const { default: PageConfigEditor } = await import('../components/PageConfigEditor.vue')
    const wrapper = mount(PageConfigEditor as any, {
      props: { visible: false, pageId: 'novels' },
      global: {
        mocks: { $lt: (s: string) => s, $lf: (s: string) => s },
        stubs: { FunInput: { props: ['modelValue'], template: '<input :value="modelValue" />' }, FunSelect: true }
      }
    })
    await wrapper.setProps({ visible: true })
    await new Promise(r => setTimeout(r, 100))
    const checks = wrapper.findAll('.check-item').map(c => (c.find('input').element as HTMLInputElement).checked + ':' + c.text())
    console.log('EDITOR CHECKS:', JSON.stringify(checks))
    const rows = wrapper.findAll('.field-row').map(r => ({
      label: (r.find('input').element as HTMLInputElement).value,
      editor: (r.find('select').element as HTMLSelectElement).value
    }))
    console.log('EDITOR ROWS:', JSON.stringify(rows))
    const typeOptions = wrapper.findAll('.add-type-row select').at(1)!.findAll('option').map(o => o.text())
    console.log('NEW FIELD TYPES:', JSON.stringify(typeOptions))
    expect(rows.some(r => r.label === '小说封面' && r.editor === 'cover')).toBe(true)
    expect(typeOptions).toContain('封面')
  })
})