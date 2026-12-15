import { ref, computed, watch, type Ref } from 'vue'
import saveManager from '../utils/SaveManager'

export interface PaginationConfig {
  currentPage: number
  totalPages: number
  pageSize: number
  totalItems: number
  itemType: string
}

export interface PageConfigForPagination {
  /** 每页条数。页面配置里没写时用默认值。 */
  defaultPageSize?: number
  /** 页面 id。同一份代码被多个页面复用时，靠它分开记页码。 */
  id?: string
  /** 页面类型，旧配置里也可能只写了这个 */
  pageType?: string
}

/** 页码记在 sessionStorage 里，按页面分开存。 */
const PAGINATION_STATE_PREFIX = 'grm:pagination:'

/**
 * 这一页记住页码用的键。
 * 用页面 id 而不是类型，游戏和「游戏 2」这种同类型的两个页面各记各的。
 * 只传了每页条数的调用（数据库、刮削库）没有页面 id，返回 null 表示不记忆，
 * 免得这几个页面挤在同一个键上互相串页码。
 * @param pageConfig 页面配置，或直接给每页条数
 * @returns sessionStorage 的键；这个调用不参与记忆时为 null
 */
export function paginationStateKey(pageConfig: PageConfigForPagination | number): string | null {
  if (typeof pageConfig === 'number') return null
  const pageKey = pageConfig?.pageType || pageConfig?.id
  return pageKey ? `${PAGINATION_STATE_PREFIX}${String(pageKey)}` : null
}

/**
 * 读上次停在第几页。
 * 没有记录、记的内容坏了或者不是正整数时，都从第一页开始。
 * @param key sessionStorage 的键
 * @returns 页码范围至少是 1
 */
export function readSavedPage(key: string): number {
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return 1
    const saved = Number.parseInt(raw, 10)
    return Number.isFinite(saved) && saved >= 1 ? saved : 1
  } catch {
    return 1
  }
}

/**
 * 记下现在停在第几页。
 * 存不进去（隐私模式、配额满）也不影响这一次浏览。
 * @param key sessionStorage 的键
 * @param page 当前页码
 */
export function writeSavedPage(key: string, page: number): void {
  try {
    window.sessionStorage.setItem(key, String(page))
  } catch {
    // 忽略：只是记不住，页面本身照常翻
  }
}

/**
 * 通用分页逻辑 composable
 * @param filteredItems - 筛选后的项目列表
 * @param pageConfig - 页面配置对象（包含 defaultPageSize）
 * @param itemType - 项目类型（用于配置显示）
 */
export function usePagination<T>(
  filteredItems: Ref<T[]>,
  pageConfig: PageConfigForPagination | number,
  itemType = '项目'
) {
  /** 页面配置里写的每页条数。只传数字的调用就是那个数字。 */
  const configDefaultPageSize = typeof pageConfig === 'number' ? pageConfig : pageConfig.defaultPageSize
  const defaultPageSize = configDefaultPageSize || 20

  /** 这一页的页码存在哪个键下。换个路由再回来，还从这里读。 */
  const stateKey = paginationStateKey(pageConfig)

  // 分页状态：有记录就从记录的那一页开始
  const currentPage = ref(stateKey ? readSavedPage(stateKey) : 1)
  const pageSize = ref(defaultPageSize)
  const totalPages = ref(0)

  /**
   * 分页显示的项目列表
   */
  const paginatedItems = computed(() => {
    if (!filteredItems.value || filteredItems.value.length === 0) return []
    const start = (currentPage.value - 1) * pageSize.value
    const end = start + pageSize.value
    return filteredItems.value.slice(start, end)
  })

  /**
   * 当前页的起始索引
   */
  const currentPageStartIndex = computed(() => {
    return (currentPage.value - 1) * pageSize.value
  })

  /**
   * 分页配置（用于 PaginationNav 组件）
   */
  const paginationConfig = computed<PaginationConfig>(() => {
    return {
      currentPage: currentPage.value,
      totalPages: totalPages.value,
      pageSize: pageSize.value,
      totalItems: filteredItems.value.length,
      itemType
    }
  })

  /**
   * 更新分页信息
   */
  function updatePagination() {
    totalPages.value = Math.ceil(filteredItems.value.length / pageSize.value)
    // 确保当前页不超过总页数
    if (currentPage.value > totalPages.value && totalPages.value > 0) {
      currentPage.value = totalPages.value
    }
    // 如果当前页为0且没有数据，重置为1
    if (currentPage.value === 0 && filteredItems.value.length > 0) {
      currentPage.value = 1
    }
  }

  /**
   * 处理分页变化
   */
  function handlePageChange(pageNum: number) {
    currentPage.value = pageNum
  }

  /**
   * 重置到第一页
   */
  function resetToFirstPage() {
    currentPage.value = 1
  }

  /**
   * 换页就记下来。
   * 从列表点进资源、去首页或别的页面办完事再回来，重新挂载时读回这一页，
   * 不再永远从第一页开始。程序重开时 sessionStorage 清空，仍从第一页开始。
   */
  watch(currentPage, (page) => {
    if (!stateKey) return
    writeSavedPage(stateKey, page)
  })

  /**
   * 从页面配置加载分页配置
   * 注意：现在只从页面配置读取，不再从设置页读取
   * @param pageId - 页面 ID（如 'games', 'images'）
   */
  async function loadPaginationSettings(pageId: string) {
    console.log(`[loadPaginationSettings] 开始加载分页设置（仅从页面配置）`, {
      pageId,
      itemType,
      defaultPageSize,
      currentPageSize: pageSize.value,
      pageConfigDefaultPageSize: configDefaultPageSize
    })
    
    try {
      // 只使用页面配置中的 defaultPageSize
      const newPageSize = configDefaultPageSize || defaultPageSize
      
      console.log(`[loadPaginationSettings] 从页面配置读取的分页大小`, {
        newPageSize,
        pageConfigDefaultPageSize: configDefaultPageSize,
        fallbackDefaultPageSize: defaultPageSize
      })

      // 更新分页大小
      if (pageSize.value !== newPageSize) {
        console.log(`[loadPaginationSettings] 分页大小需要更新`, {
          oldPageSize: pageSize.value,
          newPageSize
        })
        
        pageSize.value = newPageSize

        // 重新计算分页
        updatePagination()

        console.log(`${itemType}列表分页设置已更新:`, {
          listPageSize: pageSize.value,
          totalPages: totalPages.value,
          currentPage: currentPage.value
        })
      } else {
        console.log(`[loadPaginationSettings] 分页大小无需更新`, {
          currentPageSize: pageSize.value,
          newPageSize
        })
      }
    } catch (error) {
      console.error(`[loadPaginationSettings] 加载${itemType}分页设置失败:`, error)
      // 使用默认值
      pageSize.value = defaultPageSize
    }
    
    console.log(`[loadPaginationSettings] 最终分页大小`, {
      pageId,
      itemType,
      finalPageSize: pageSize.value
    })
  }

  // 监听筛选结果变化，更新分页信息
  watch(
    filteredItems,
    () => {
      updatePagination()
    },
    { immediate: false }
  )

  // 初始化时更新分页
  updatePagination()

  return {
    // 状态
    currentPage,
    pageSize,
    totalPages,
    
    // 计算属性
    paginatedItems,
    currentPageStartIndex,
    paginationConfig,
    
    // 方法
    updatePagination,
    handlePageChange,
    resetToFirstPage,
    loadPaginationSettings
  }
}

