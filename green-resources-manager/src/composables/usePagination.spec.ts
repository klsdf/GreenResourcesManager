import { describe, it, expect, beforeEach } from 'vitest'
import { ref, nextTick } from 'vue'
import { usePagination, paginationStateKey, readSavedPage, writeSavedPage } from './usePagination'

/**
 * 分页的“记住上次停在第几页”。
 * 以前离开资源页再回来一定从第一页开始，这里守住那份记忆。
 */
describe('usePagination 页码记忆', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  const createItems = (count: number) => ref(Array.from({ length: count }, (_, index) => ({ id: index + 1 })))

  it('没有记录时从第一页开始', () => {
    const pagination = usePagination(createItems(10), { id: 'images', defaultPageSize: 4 }, '漫画')
    expect(pagination.currentPage.value).toBe(1)
  })

  it('重新进入这一页时停在上次那一页', async () => {
    const first = usePagination(createItems(40), { id: 'images', defaultPageSize: 4 }, '漫画')
    first.handlePageChange(4)
    await nextTick()
    expect(readSavedPage(paginationStateKey({ id: 'images', defaultPageSize: 4 })!)).toBe(4)

    // 换路由再回来，组件重新创建，相当于新开一次 composable
    const second = usePagination(createItems(40), { id: 'images', defaultPageSize: 4 }, '漫画')
    expect(second.currentPage.value).toBe(4)
    expect(second.paginatedItems.value[0]).toEqual({ id: 13 })
  })

  it('每一页各记各的，不互相串', async () => {
    const games = usePagination(createItems(40), { id: 'games', defaultPageSize: 4 }, '游戏')
    const images = usePagination(createItems(40), { id: 'images', defaultPageSize: 4 }, '漫画')
    games.handlePageChange(3)
    await nextTick()

    expect(images.currentPage.value).toBe(1)
    expect(usePagination(createItems(40), { id: 'games', defaultPageSize: 4 }, '游戏').currentPage.value).toBe(3)
  })

  it('记录的页码超过总页数时夹到最后一页并写回', async () => {
    writeSavedPage(paginationStateKey({ id: 'images', defaultPageSize: 4 })!, 9)
    const items = createItems(10)
    const pagination = usePagination(items, { id: 'images', defaultPageSize: 4 }, '漫画')

    // 10 条、每页 4 条，只有 3 页，第 9 页要夹到最后一页
    expect(pagination.currentPage.value).toBe(3)
    await nextTick()
    expect(readSavedPage(paginationStateKey({ id: 'images', defaultPageSize: 4 })!)).toBe(3)
  })

  it('只传每页条数的调用不记忆页码', async () => {
    const pagination = usePagination(createItems(120), 50, '条记录')
    expect(pagination.pageSize.value).toBe(50)
    pagination.handlePageChange(2)
    await nextTick()
    expect(Object.keys({ ...window.sessionStorage })).toHaveLength(0)
    expect(usePagination(createItems(120), 50, '条记录').currentPage.value).toBe(1)
  })

  it('记录内容坏了也不会卡在错误页码', () => {
    writeSavedPage('grm:pagination:images', Number.NaN)
    expect(readSavedPage('grm:pagination:images')).toBe(1)
    window.sessionStorage.setItem('grm:pagination:images', 'abc')
    expect(readSavedPage('grm:pagination:images')).toBe(1)
  })
})