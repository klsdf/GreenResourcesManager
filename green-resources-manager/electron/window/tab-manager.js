const { BrowserView, app } = require('electron')
const path = require('path')
const fs = require('fs')
const { resolveMainPreloadPath } = require('../utils/preload-path')
const { normalizeWebUrl } = require('../utils/open-browser-url')

/**
 * 标签页管理器
 * 管理主窗口中的 BrowserView 标签页
 */
class TabManager {
  constructor(mainWindow, isDev = false) {
    this.mainWindow = mainWindow
    this.isDev = isDev
    this.tabs = new Map() // Map<tabId, { id, view, url, title, isHome }>
    this.activeTabId = null
    this.sidebarWidth = 0 // 标签页覆盖整个窗口，不需要预留侧边栏宽度
    this.headerHeight = 0 // 标签页从窗口顶部开始
    // 只有底部播放条真的出现时才留高度。写死 80 时，没在播音乐也会空出一条，主页从缝里露出来。
    this.audioPlayerHeight = 0
    this.tabBarHeight = 40 // 标签栏高度
    /** 标签页 BrowserView 与主窗口加载同一份 preload，内部页面才能调用 IPC */
    this.preloadPath = resolveMainPreloadPath()

    // 监听窗口大小变化
    if (mainWindow) {
      mainWindow.on('resize', () => this.updateAllTabBounds())
    }

    // 创建默认主页标签页
    this.createHomeTab()
  }

  /**
   * 创建默认主页标签页（特殊标签页，不创建BrowserView）
   */
  createHomeTab() {
    const homeTabId = 'home-tab'
    const homeTabInfo = {
      id: homeTabId,
      view: null, // 主页标签页没有BrowserView
      url: null,
      title: '主页',
      isHome: true // 标记为主页标签页
    }
    this.tabs.set(homeTabId, homeTabInfo)
    this.activeTabId = homeTabId
    
    // 通知渲染进程主页标签页已创建
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('tab-loaded', { tabId: homeTabId, url: null })
      this.mainWindow.webContents.send('tab-activated', { tabId: homeTabId })
    }
    
    console.log('✅ 创建默认主页标签页')
  }

  /**
   * 判断这个地址是不是网页。
   * 外部网站标签只允许停留在 http 或 https 上。
   * @param {string} target 即将打开的地址
   * @returns {boolean} 是网页地址时为 true
   */
  isWebUrl(target) {
    return !!normalizeWebUrl(target)
  }

  /**
   * 创建新标签页
   * @param {string} url - 要加载的 URL（可选，默认空白页）
   * @param {string} title - 标签页标题（可选）
   * @param {{ external?: boolean }} options - external 为 true 时按外部网站打开，不注入应用权限
   * @returns {string} 标签页 ID
   */
  createTab(url = null, title = '新标签页', options = {}) {
    /** 外部网站不能拿到应用的 preload，否则任意网页都能调用本机接口。 */
    const external = options.external === true
    const tabId = `tab-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    
    // 创建 BrowserView
    const view = new BrowserView({
      webPreferences: external
        ? {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            partition: 'persist:websites'
          }
        : {
            nodeIntegration: false,
            contextIsolation: true,
            webSecurity: false,
            preload: this.preloadPath
          }
    })

    if (external) {
      // 页面里再开的窗口也留在软件标签里，仍然只接受网页地址。
      view.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
        const safeUrl = normalizeWebUrl(nextUrl)
        if (!safeUrl) {
          return { action: 'deny' }
        }
        this.createTab(safeUrl, '新标签页', { external: true })
        return { action: 'deny' }
      })
      view.webContents.on('will-navigate', (event, nextUrl) => {
        if (!this.isWebUrl(nextUrl)) {
          event.preventDefault()
        }
      })
    }

    // 确定要加载的 URL
    let targetUrl = url
    if (!targetUrl) {
      // 加载空白页面
      const appPath = app.getAppPath()

      // 尝试多个可能的路径
      const possiblePaths = [
        path.join(appPath, 'public', 'html', 'blank-tab.html'),
        path.join(appPath, 'html', 'blank-tab.html'),
        path.join(__dirname, '../../html/blank-tab.html')
      ]

      let blankPagePath = possiblePaths.find(p => fs.existsSync(p))
      
      if (!blankPagePath) {
        // 如果都找不到，使用第一个路径（让 Electron 报错）
        blankPagePath = possiblePaths[0]
        console.warn('⚠️ 警告: 找不到 blank-tab.html 文件，尝试的路径:', possiblePaths)
      }
      
      targetUrl = `file://${blankPagePath.replace(/\\/g, '/')}`
      console.log('✅ 空白标签页路径:', targetUrl)
    }

    // 加载 URL
    view.webContents.loadURL(targetUrl).catch(err => {
      console.error('加载标签页 URL 失败:', err)
    })

    // 监听页面标题变化
    view.webContents.on('page-title-updated', (event, title) => {
      this.updateTabTitle(tabId, title)
    })

    // 监听页面加载完成
    view.webContents.on('did-finish-load', () => {
      // 通知渲染进程标签页已加载
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('tab-loaded', { tabId, url: targetUrl })
      }
    })

    // 存储标签页信息
    const tabInfo = {
      id: tabId,
      view: view,
      url: targetUrl,
      title: title,
      isHome: false, // 普通标签页
      external, // 外部网站标签，导航时继续限制为网页地址
      audioPlayer: false, // 是否为音乐播放器标签页
      audioTrackId: null // 音乐播放器当前打开的音频 ID
    }
    this.tabs.set(tabId, tabInfo)

    // 设置为活动标签页
    this.setActiveTab(tabId)

    console.log('✅ 创建新标签页:', tabId, targetUrl)
    return tabId
  }

  /**
   * 打开或复用音乐播放器标签页。
   * 播放器只保留一个：换歌时更新已有标签，避免每首歌都开一个新标签。
   * @param {string} url - 播放器页面地址
   * @param {string} title - 标签页标题
   * @param {string} trackId - 要播放的音频 ID
   * @returns {string} 标签页 ID
   */
  openAudioPlayerTab(url, title, trackId) {
    const existing = Array.from(this.tabs.values()).find(
      (tab) => tab.audioPlayer && tab.view && !tab.view.webContents.isDestroyed()
    )

    if (existing) {
      // 同一首歌只切回播放器；换歌才重新加载页面
      if (existing.audioTrackId !== trackId) {
        existing.audioTrackId = trackId
        existing.url = url
        existing.title = title
        existing.view.webContents.loadURL(url).catch((err) => {
          console.error('加载音乐播放器失败:', err)
        })
      }
      this.setActiveTab(existing.id)
      return existing.id
    }

    const tabId = this.createTab(url, title)
    const tabInfo = this.tabs.get(tabId)
    if (tabInfo) {
      tabInfo.audioPlayer = true
      tabInfo.audioTrackId = trackId
    }
    return tabId
  }

  /**
   * 设置活动标签页
   * @param {string} tabId - 标签页 ID
   */
  setActiveTab(tabId) {
    if (!this.tabs.has(tabId)) {
      console.warn('标签页不存在:', tabId)
      return
    }

    const activeTab = this.tabs.get(tabId)
    
    // 如果是主页标签页，隐藏所有BrowserView
    if (activeTab.isHome) {
      this.tabs.forEach((tabInfo, id) => {
        if (tabInfo.view) {
          this.mainWindow.removeBrowserView(tabInfo.view)
        }
      })
      this.activeTabId = tabId
      
      // 通知渲染进程活动标签页已改变
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('tab-activated', { tabId })
      }
      return
    }

    // 隐藏所有标签页
    this.tabs.forEach((tabInfo, id) => {
      if (id !== tabId && tabInfo.view) {
        this.mainWindow.removeBrowserView(tabInfo.view)
      }
    })

    // 显示活动标签页
    if (activeTab.view) {
      this.mainWindow.setBrowserView(activeTab.view)
      this.updateTabBounds(tabId)
      this.activeTabId = tabId
      // 把键盘焦点交给标签页，视频播放器的空格和方向键才能马上生效
      if (!activeTab.view.webContents.isDestroyed()) {
        activeTab.view.webContents.focus()
      }

      // 通知渲染进程活动标签页已改变
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('tab-activated', { tabId })
      }
    }
  }

  /**
   * 关闭标签页
   * @param {string} tabId - 标签页 ID
   */
  closeTab(tabId) {
    if (!this.tabs.has(tabId)) {
      console.warn('标签页不存在:', tabId)
      return
    }

    const tabInfo = this.tabs.get(tabId)
    
    // 主页标签页不能被关闭（这是硬性规则，永远不能删除）
    if (tabInfo.isHome) {
      console.log('主页标签页不能被关闭')
      return
    }
    
    // 如果是活动标签页，需要切换到其他标签页
    if (this.activeTabId === tabId) {
      // 找到其他标签页（优先切换到主页）
      const otherTabs = Array.from(this.tabs.keys()).filter(id => id !== tabId)
      if (otherTabs.length > 0) {
        // 优先切换到主页，否则切换到最后一个标签页
        const homeTab = otherTabs.find(id => this.tabs.get(id).isHome)
        const targetTab = homeTab || otherTabs[otherTabs.length - 1]
        this.setActiveTab(targetTab)
      } else {
        // 没有其他标签页了，应该切换到主页标签页（主页标签页应该始终存在）
        const homeTab = Array.from(this.tabs.keys()).find(id => this.tabs.get(id).isHome)
        if (homeTab) {
          this.setActiveTab(homeTab)
        } else {
          // 如果主页标签页也不存在（不应该发生），隐藏所有 BrowserView
          if (tabInfo.view) {
            this.mainWindow.removeBrowserView(tabInfo.view)
          }
          this.activeTabId = null
        }
      }
    } else {
      // 不是活动标签页，直接移除
      if (tabInfo.view) {
        this.mainWindow.removeBrowserView(tabInfo.view)
      }
    }

    // 销毁 BrowserView
    if (tabInfo.view && !tabInfo.view.webContents.isDestroyed()) {
      tabInfo.view.webContents.destroy()
    }

    // 从 Map 中移除
    this.tabs.delete(tabId)

    // 通知渲染进程标签页已关闭
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('tab-closed', { tabId })
    }
  }

  /**
   * 更新标签页标题
   * @param {string} tabId - 标签页 ID
   * @param {string} title - 新标题
   */
  updateTabTitle(tabId, title) {
    if (!this.tabs.has(tabId)) {
      return
    }

    const tabInfo = this.tabs.get(tabId)
    tabInfo.title = title

    // 通知渲染进程标题已更新
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('tab-title-updated', { tabId, title })
    }
  }

  /**
   * 更新标签页 URL
   * @param {string} tabId - 标签页 ID
   * @param {string} url - 新 URL
   */
  navigateTab(tabId, url) {
    if (!this.tabs.has(tabId)) {
      console.warn('标签页不存在:', tabId)
      return
    }

    const tabInfo = this.tabs.get(tabId)
    if (tabInfo.external && !this.isWebUrl(url)) {
      console.warn('外部网站标签拒绝打开非网页地址:', url)
      return
    }
    tabInfo.url = url
    tabInfo.view.webContents.loadURL(url).catch(err => {
      console.error('导航标签页失败:', err)
    })
  }

  /**
   * 更新单个标签页的边界
   * @param {string} tabId - 标签页 ID
   */
  updateTabBounds(tabId) {
    if (!this.tabs.has(tabId) || !this.mainWindow || this.mainWindow.isDestroyed()) {
      return
    }

    const tabInfo = this.tabs.get(tabId)
    
    // 主页标签页没有 BrowserView，不需要更新边界
    if (!tabInfo.view) {
      return
    }

    // 用内容区尺寸，不要用含标题栏的窗口外框。外框更高，标签页会按错高度，底边对不齐。
    const content = this.mainWindow.getContentBounds()
    const audioHeight = Math.max(0, this.audioPlayerHeight || 0)
    const viewBounds = {
      x: 0, // 从窗口最左侧开始
      y: this.tabBarHeight, // 从标签栏下方开始
      width: content.width, // 覆盖整个内容区宽度
      height: Math.max(0, content.height - this.tabBarHeight - audioHeight)
    }

    tabInfo.view.setBounds(viewBounds)
  }

  /**
   * 设置底部播放条占用的高度，并立刻重排当前标签页。
   * 播放条收起或不存在时必须传 0，标签页才能铺到窗口底边，主页不会从下面露出来。
   * @param {number} height 播放条高度，单位是像素
   */
  setAudioPlayerHeight(height) {
    const next = Math.max(0, Math.round(Number(height) || 0))
    if (next === this.audioPlayerHeight) return
    this.audioPlayerHeight = next
    this.updateAllTabBounds()
  }

  /**
   * 更新所有标签页的边界
   */
  updateAllTabBounds() {
    // 只更新活动标签页的边界（且该标签页必须有 BrowserView）
    if (this.activeTabId && this.tabs.has(this.activeTabId)) {
      const activeTab = this.tabs.get(this.activeTabId)
      // 只有非主页标签页（有 BrowserView）才需要更新边界
      if (activeTab && activeTab.view) {
        this.updateTabBounds(this.activeTabId)
      }
    }
  }

  /**
   * 获取所有标签页信息
   * @returns {Array} 标签页列表
   */
  getAllTabs() {
    return Array.from(this.tabs.values()).map(tab => ({
      id: tab.id,
      url: tab.url,
      title: tab.title,
      isHome: tab.isHome || false
    }))
  }

  /**
   * 获取活动标签页 ID
   * @returns {string|null}
   */
  getActiveTabId() {
    // 如果没有活动标签页，返回主页标签页 ID（主页标签页应该始终存在）
    return this.activeTabId || 'home-tab'
  }

  /**
   * 清理所有标签页（保留主页标签页）
   */
  destroy() {
    // 保存主页标签页信息
    const homeTab = this.tabs.get('home-tab')
    
    // 销毁所有非主页标签页的 BrowserView
    this.tabs.forEach((tabInfo, tabId) => {
      if (!tabInfo.isHome && tabInfo.view && !tabInfo.view.webContents.isDestroyed()) {
        tabInfo.view.webContents.destroy()
      }
    })
    
    // 清除所有标签页
    this.tabs.clear()
    
    // 恢复主页标签页（如果存在）
    if (homeTab) {
      this.tabs.set('home-tab', homeTab)
      this.activeTabId = 'home-tab'
    } else {
      // 如果主页标签页不存在，重新创建它
      this.createHomeTab()
    }
  }
}

// 导出单例
let tabManagerInstance = null

/**
 * 获取标签页管理器实例
 * @param {BrowserWindow} mainWindow - 主窗口
 * @param {boolean} isDev - 是否为开发环境
 * @returns {TabManager}
 */
function getTabManager(mainWindow, isDev) {
  if (!tabManagerInstance) {
    tabManagerInstance = new TabManager(mainWindow, isDev)
  }
  return tabManagerInstance
}

/**
 * 重置标签页管理器实例（用于测试或重新初始化）
 */
function resetTabManager() {
  if (tabManagerInstance) {
    tabManagerInstance.destroy()
    tabManagerInstance = null
  }
}

module.exports = {
  getTabManager,
  resetTabManager
}
