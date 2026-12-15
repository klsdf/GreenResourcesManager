/**
 * 输出管道断开时，往里面写日志会抛出 EPIPE。
 * Electron 启动之后会换成自己的 stdout，只包启动前那一条没用。
 * 这里同时包住当前的输出流和 console 方法，日志写失败就丢掉，不要弹出主进程错误框。
 * @param {import('stream').Writable | null | undefined} stream 标准输出或标准错误
 */
function ignoreBrokenPipe(stream) {
  if (!stream || typeof stream.write !== 'function' || typeof stream.on !== 'function') return
  /** 当前这层 write 已经包过就跳过；Electron 把 write 换掉之后要重新包。 */
  if (stream.write.name === 'writeWithoutBrokenPipe') return
  stream.on('error', (error) => {
    if (error && error.code === 'EPIPE') return
  })
  const originalWrite = stream.write
  stream.write = function writeWithoutBrokenPipe(chunk, encoding, callback) {
    try {
      return originalWrite.call(this, chunk, encoding, callback)
    } catch (error) {
      if (error && error.code === 'EPIPE') return true
      throw error
    }
  }
}

/**
 * 包住 console 的几种输出。调用时再去包当前的 stdout，避免包到已经被换掉的旧流。
 */
function patchConsole() {
  ignoreBrokenPipe(process.stdout)
  ignoreBrokenPipe(process.stderr)
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    const current = console[method]
    if (typeof current !== 'function' || current.name === 'patchedConsoleMethod') continue
    console[method] = function patchedConsoleMethod(...args) {
      try {
        return current.apply(console, args)
      } catch (error) {
        if (error && error.code === 'EPIPE') return
        throw error
      }
    }
  }
}

patchConsole()

const { app, BrowserWindow, dialog, ipcMain, shell, screen, nativeImage, protocol } = require('electron')

patchConsole()

/**
 * Electron 用这个对话框展示主进程里没接住的异常。
 * 管道断开不属于程序错误，不再弹出来。
 * @param {string} title 标题
 * @param {string} content 正文
 */
const originalShowErrorBox = dialog.showErrorBox.bind(dialog)
dialog.showErrorBox = (title, content) => {
  const text = `${title || ''}\n${content || ''}`
  if (text.includes('EPIPE') || text.includes('broken pipe')) return
  originalShowErrorBox(title, content)
}

process.on('uncaughtException', (error) => {
  if (error && (error.code === 'EPIPE' || String(error.message || '').includes('broken pipe'))) return
})
const { autoUpdater } = require('electron-updater')
const path = require('path')
const { spawn } = require('child_process')
const fs = require('fs')
const shellExtract = require('./services/shell-extract')

/**
 * 本次是不是从资源管理器右键拉起来的。
 * 右键时当前目录是压缩包所在文件夹，要先切回程序目录，否则读不到密码本。
 */
const shellExtractPathsAtLaunch = shellExtract.parseExtractPaths(process.argv)
if (shellExtractPathsAtLaunch.length > 0) {
  shellExtract.ensureAppWorkingDirectory()
}

// 引入系统托盘模块
const systemTray = require('./tray/system-tray')
// 引入窗口模块
const mainWindowModule = require('./window/main-window')
const videoWindowModule = require('./window/video-window')
const petWindowModule = require('./window/pet-window')
// 引入菜单模块
const appMenu = require('./menu/app-menu')
// 引入服务模块
const gameProcess = require('./services/game-process')
const screenshot = require('./services/screenshot')
const shortcuts = require('./services/shortcuts')
const autoUpdaterService = require('./services/auto-updater')
const apiServer = require('./api-server')
// 引入 IPC 处理器模块
const dialogHandlers = require('./ipc/dialog-handlers')
const fileHandlers = require('./ipc/file-handlers')
const workshopHandlers = require('./ipc/workshop-handlers')
const pathHandlers = require('./ipc/path-handlers')
const systemHandlers = require('./ipc/system-handlers')
const settingsHandlers = require('./ipc/settings-handlers')
const mediaHandlers = require('./ipc/media-handlers')
const tabHandlers = require('./ipc/tab-handlers')
const videoPlayerHandlers = require('./ipc/video-player-handlers')
const websiteScreenshot = require('./services/website-screenshot')
// 引入工具模块
const fileUtils = require('./utils/file-utils')
const pathUtils = require('./utils/path-utils')
const windowsUtils = require('./utils/windows-utils')
const constants = require('./utils/constants')
const sqlite = require('./database/sqlite')
const tagIndex = require('./database/tagIndex')
const scraperDb = require('./database/scraper-db')

// 判断是否为开发环境
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

const disableGpu = process.env.ELECTRON_DISABLE_GPU === '1' || process.env.GRM_DISABLE_GPU === '1'
if (disableGpu) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('disable-gpu-compositing')
  console.log('GPU acceleration disabled by environment flag')
} else {
  const angle = (process.env.GRM_ANGLE || 'd3d11').toLowerCase()
  app.commandLine.appendSwitch('use-angle', angle)
  let profile = (process.env.GRM_GPU_PROFILE || '').toLowerCase()
  if (!profile) {
    try {
      if (process.platform === 'win32') {
        const result = require('child_process').spawnSync('powershell', [
          '-Command',
          'Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name | ConvertTo-Json -Depth 5'
        ], { encoding: 'utf-8', timeout: 1500 })
        const names = JSON.parse(result.stdout || '[]')
        const nameStr = Array.isArray(names) ? names.join(' ').toLowerCase() : String(names || '').toLowerCase()
        if (nameStr.includes('amd') || nameStr.includes('radeon')) profile = 'amd'
        else if (nameStr.includes('nvidia') || nameStr.includes('geforce') || nameStr.includes('quadro')) profile = 'nvidia'
        else if (nameStr.includes('intel')) profile = 'intel'
      }
    } catch (e) {}
  }
  if (profile === 'amd') {
    app.commandLine.appendSwitch('disable-features', 'CanvasOopRasterization')
  } else {
    app.commandLine.appendSwitch('disable-features', 'CanvasOopRasterization,Vulkan')
    app.commandLine.appendSwitch('disable-direct-composition')
  }
  console.log('GPU acceleration profile applied:', { angle, profile: profile || 'auto' })
}

// 是否启用最小化到托盘功能
let minimizeToTrayEnabled = true

/**
 * 创建主窗口。
 * 右键解压拉起时先不显示，避免一解压就把整个主界面弹出来。
 * @param {boolean} showWhenReady 页面准备好后是否显示
 * @returns {import('electron').BrowserWindow}
 */
function createWindow(showWhenReady = true) {
  return mainWindowModule.createMainWindow(
    isDev,
    () => minimizeToTrayEnabled,
    () => systemTray.getTray(),
    (options) => systemTray.displayBalloon(options),
    { showWhenReady }
  )
}

// 单实例锁。右键传来的路径放在附加数据里，不靠命令行开关。
// 软件已经开着时，系统经常把 -- 开头的参数弄丢，只聚焦窗口、不开始解压。
const gotTheLock = app.requestSingleInstanceLock({
  extractPaths: shellExtractPathsAtLaunch
})

if (!gotTheLock) {
  // 如果获取锁失败，说明已有实例在运行，直接退出
  console.log('应用已在运行，退出当前实例')
  app.quit()
} else {
  process.on('SIGINT', () => {
    console.log('收到 SIGINT，准备退出应用')
    app.quit()
  })
  process.on('SIGTERM', () => {
    console.log('收到 SIGTERM，准备退出应用')
    app.quit()
  })
  // 右键可能在主进程还没准备好时就连着点了多个文件，先收进队列
  shellExtract.acceptPaths(shellExtractPathsAtLaunch)

  // 监听第二个实例启动的事件
  app.on('second-instance', (event, commandLine, workingDirectory, additionalData) => {
    const extractPaths = shellExtract.collectExtractPaths(commandLine, additionalData)
    if (extractPaths.length > 0) {
      // 已经在运行时，右键只解压，不把主窗口抢到前面
      console.log('[右键解压] 收到解压请求:', extractPaths)
      shellExtract.acceptPaths(extractPaths)
      return
    }

    // 当用户尝试启动第二个实例时，将焦点移到已运行的应用窗口
    console.log('检测到第二个实例启动，将焦点移到已运行的窗口')
    
    const mainWindow = mainWindowModule.getMainWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      // 使用主窗口模块的方法显示并聚焦窗口
      mainWindowModule.showAndFocusMainWindow()
      console.log('已运行的窗口已显示并聚焦')
    } else {
      // 如果窗口不存在（可能被销毁了），重新创建
      console.log('主窗口不存在，重新创建窗口')
      createWindow()
    }
  })
  
  // 当 Electron 完成初始化并准备创建浏览器窗口时调用此方法
  app.whenReady().then(() => {
    patchConsole()
    shellExtract.registerIpcHandlers(ipcMain, {
      showMainWindow: () => {
        const existing = mainWindowModule.getMainWindow()
        if (!existing || existing.isDestroyed()) createWindow(true)
        else mainWindowModule.showAndFocusMainWindow()
      }
    })
    // 右键解压不依赖页面加载，准备好就先开始，免得干等主界面
    shellExtract.startQueue()
    shellExtract.refreshInstalledMenu().catch((error) => {
      console.error('[右键解压] 更新右键命令失败:', error)
    })

    // 注册 archive 协议，用于 CBZ 漫画包内图片（archive:///path/to/file.cbz#entryName）
    const AdmZip = require('adm-zip')
    protocol.interceptBufferProtocol('archive', (request, callback) => {
      try {
        const u = new URL(request.url)
        let archivePath = decodeURIComponent(u.pathname || '')
        if (process.platform === 'win32' && archivePath.startsWith('/') && archivePath.length > 2 && archivePath[2] === ':') {
          archivePath = path.normalize(archivePath.slice(1))
        } else if (archivePath.startsWith('/')) {
          archivePath = path.normalize(archivePath.slice(1))
        }
        const entryName = u.hash ? decodeURIComponent(u.hash.slice(1)) : ''
        if (!archivePath || !entryName) {
          callback(Buffer.alloc(0))
          return
        }
        const zip = new AdmZip(archivePath)
        const entry = zip.getEntry(entryName)
        if (!entry) {
          callback(Buffer.alloc(0))
          return
        }
        const buffer = entry.getData()
        callback(buffer)
      } catch (e) {
        console.error('archive protocol error:', e)
        callback(Buffer.alloc(0))
      }
    })

    // 先把封面收进各自的资源文件夹，再打开窗口。这样界面读到的已经是新路径。
    try {
      const saveLayout = require('./utils/save-layout')
      saveLayout.migrateResourceFolders(sqlite.getSaveDataDirectory(), sqlite.getDatabasePath())
    } catch (error) {
      console.error('[存档目录] 整理封面目录失败:', error)
    }

    // 右键解压时主窗口先藏起来，进度显示在单独的小窗里
    createWindow(shellExtractPathsAtLaunch.length === 0)
    appMenu.createMenu(() => mainWindowModule.getMainWindow())
    
    // 获取主窗口实例
    const mainWindow = mainWindowModule.getMainWindow()
    
    // 创建系统托盘
    systemTray.createTray(mainWindow, () => minimizeToTrayEnabled, (enabled) => { minimizeToTrayEnabled = enabled })
    
    // 注册系统托盘相关的 IPC 处理器
    systemTray.registerIpcHandlers(
      ipcMain,
      () => mainWindowModule.getMainWindow(),
      () => minimizeToTrayEnabled,
      (enabled) => { minimizeToTrayEnabled = enabled }
    )
    
    // 注册主窗口相关的 IPC 处理器
    mainWindowModule.registerIpcHandlers(ipcMain)
    
    // 注册视频窗口相关的 IPC 处理器
    videoWindowModule.registerIpcHandlers(ipcMain, isDev)
    
    // 注册桌宠窗口相关的 IPC 处理器
    petWindowModule.registerIpcHandlers(ipcMain, isDev)
    
    // 注册游戏进程相关的 IPC 处理器
    gameProcess.registerIpcHandlers(ipcMain, () => mainWindowModule.getMainWindow())
    
    // 注册截图相关的 IPC 处理器
    screenshot.registerIpcHandlers(ipcMain, () => mainWindowModule.getMainWindow(), app)
    
    // 注册对话框相关的 IPC 处理器
    dialogHandlers.registerIpcHandlers(ipcMain, () => mainWindowModule.getMainWindow(), dialog)
    
    // 注册文件操作相关的 IPC 处理器
    fileHandlers.registerIpcHandlers(ipcMain, fileUtils, pathUtils)

    // 注册创意工坊公共目录相关的 IPC 处理器
    workshopHandlers.registerIpcHandlers(ipcMain)
    
    // 注册路径/URL 相关的 IPC 处理器
    pathHandlers.registerIpcHandlers(ipcMain, pathUtils)
    
    // 注册系统信息相关的 IPC 处理器
    systemHandlers.registerIpcHandlers(ipcMain, app, windowsUtils, shell, () => mainWindowModule.getMainWindow())
    
    // 注册设置相关的 IPC 处理器
    settingsHandlers.registerIpcHandlers(ipcMain, app, dialog, () => mainWindowModule.getMainWindow())
    
    // 注册媒体相关的 IPC 处理器
    mediaHandlers.registerIpcHandlers(ipcMain, shell, pathUtils)
    
    // 注册标签页相关的 IPC 处理器
    tabHandlers.registerTabHandlers(ipcMain, mainWindow, isDev)
    videoPlayerHandlers.registerVideoPlayerHandlers(ipcMain)
    // 注册网站截图相关的 IPC 处理器（隐藏窗口打开网页截首屏）
    websiteScreenshot.registerIpcHandlers(ipcMain)

    // SQLite demo 数据查询（供「数据库」页面展示）
    ipcMain.handle('sqlite-get-all-tables-data', () => sqlite.getAllTablesData())

    // ===== 标签索引（Tag Index）=====
    // 广播：向所有窗口推送标签变更
    tagIndex.setBroadcastHandler((channel, payload) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(channel, payload)
      }
    })
    // 首启/版本升级时全量构建一次索引
    tagIndex.initOnStartup()

    // 批量查询页面各字段的标签候选
    ipcMain.handle('tag-index-get-by-fields', (event, queries) => tagIndex.queryByFields(queries))
    // 单字段候选（带搜索/分页）
    ipcMain.handle('tag-index-get-by-field', (event, resourceType, field, options) =>
      tagIndex.queryByField(resourceType, field, options))
    // 查询标签引用的资源
    ipcMain.handle('tag-index-get-refs', (event, resourceType, field, tagNorm, options) =>
      tagIndex.queryRefs(resourceType, field, tagNorm, options))
    // 标签管理页列表（含未使用/疑似重复）
    ipcMain.handle('tag-index-list', (event, resourceType, field, options) =>
      tagIndex.listForManage(resourceType, field, options))
    // 重命名 / 合并 / 删除标签（回写所有引用资源）
    ipcMain.handle('tag-index-rename', (event, resourceType, field, sourceNorm, targetName) =>
      tagIndex.renameTag(resourceType, field, sourceNorm, targetName))
    ipcMain.handle('tag-index-merge', (event, resourceType, field, sourceNorms, targetName) =>
      tagIndex.mergeTags(resourceType, field, sourceNorms, targetName))
    ipcMain.handle('tag-index-remove', (event, resourceType, field, tagNorm) =>
      tagIndex.removeTag(resourceType, field, tagNorm))
    // 全量重建索引
    ipcMain.handle('tag-index-rebuild', () => tagIndex.rebuild())
    
    // 从数据库读取页面数据
    ipcMain.handle('sqlite-get-page-data', (event, pageId) => sqlite.getPageData(pageId))
    
    // 保存资源到数据库
    ipcMain.handle('sqlite-save-resource', (event, resourceType, resource) => sqlite.saveResourceToTable(resourceType, resource))
    
    // 添加资源到页面索引
    ipcMain.handle('sqlite-add-resource-to-page', (event, pageId, resourceType, resourceId) => sqlite.addResourceToPage(pageId, resourceType, resourceId))
    
    // 保存页面资源（批量）
    ipcMain.handle('sqlite-save-page-resources', (event, pageId, resources) => sqlite.savePageResources(pageId, resources))

    // 增量保存资源正文（不修改页面索引）
    ipcMain.handle('sqlite-upsert-page-resources', (event, pageId, resources) => sqlite.upsertPageResources(pageId, resources))
    
    // 从数据库删除资源
    ipcMain.handle('sqlite-delete-resource', (event, tableName, resourceId) => sqlite.deleteResourceFromTable(tableName, resourceId))

    // 删除页面及其资源数据
    ipcMain.handle('sqlite-delete-page-data', (event, pageId) => sqlite.deletePageData(pageId))

    // 按路径查找已有资源，多个页面可以共用同一条
    ipcMain.handle('sqlite-find-resource-by-path', (event, filePath) => sqlite.findResourceByPath(filePath))

    // 按资源 ID 查找已有资源，导入时用它把旧记录改到新路径
    ipcMain.handle('sqlite-find-resource-by-id', (event, resourceId) => sqlite.findResourceById(resourceId))
    
    // 将旧格式 SQL（多列）迁移为 id+jsonData 格式
    ipcMain.handle('sqlite-migrate-to-json-format', () => sqlite.migrateOldSqlToJsonFormat())
    
    // 从 JSON 迁移成就数据到 SQLite
    ipcMain.handle('sqlite-migrate-achievements', (event, customSaveDataPath) => sqlite.migrateAchievementsFromJson(customSaveDataPath))
    
    // 从 JSON 迁移设置数据到 SQLite
    ipcMain.handle('sqlite-migrate-settings', (event, customSaveDataPath) => sqlite.migrateSettingsFromJson(customSaveDataPath))
    
    // 从 SQLite 读取设置数据
    ipcMain.handle('sqlite-get-settings', () => sqlite.getSettingsFromSqlite())
    
    // 保存设置数据到 SQLite
    ipcMain.handle('sqlite-save-settings', (event, settings) => sqlite.saveSettingsToSqlite(settings))

    const onedriveBackup = require('./utils/onedrive-backup')
    // 探测本机 OneDrive 文件夹，设置页用来显示是否已连接
    ipcMain.handle('onedrive-status', () => onedriveBackup.status())
    // 立刻把存档数据库复制进 OneDrive。开关关着时模块自己跳过
    ipcMain.handle('onedrive-sync-now', () => onedriveBackup.syncNow())
    // 打开 OneDrive 里的云存档文件夹
    ipcMain.handle('onedrive-open-folder', () => onedriveBackup.openFolder())
    
    // 从 JSON 迁移用户数据到 SQLite
    ipcMain.handle('sqlite-migrate-user', (event, customSaveDataPath) => sqlite.migrateUserFromJson(customSaveDataPath))
    
    // 从 SQLite 读取用户数据
    ipcMain.handle('sqlite-get-user', () => sqlite.getUserFromSqlite())
    
    // 保存用户数据到 SQLite
    ipcMain.handle('sqlite-save-user', (event, user) => sqlite.saveUserToSqlite(user))
    
    // 刮削库数据库操作
    ipcMain.handle('scraper-db-import', (event, scrapableFieldsByTable, sourceDbPath) => scraperDb.scraperDbImportFromArchive(scrapableFieldsByTable, sourceDbPath))
    ipcMain.handle('scraper-db-get-all', () => scraperDb.scraperDbGetAll())
    ipcMain.handle('scraper-db-clear', () => scraperDb.scraperDbClear())
    ipcMain.handle('scraper-db-search', (event, sourceTable, name, resourcePath) => scraperDb.scraperDbSearch(sourceTable, name, resourcePath))
    ipcMain.handle('scraper-db-apply', (event, sourceTable, mainResourceId, jsonData) => scraperDb.scraperDbApplyToResource(sourceTable, mainResourceId, jsonData))
    ipcMain.handle('scraper-db-read-external', (event, dbPath) => scraperDb.scraperDbReadExternal(dbPath))
    ipcMain.handle('scraper-db-merge', (event, overwrites, adds) => scraperDb.scraperDbMerge(overwrites, adds))
    
    // 注册快捷键相关的 IPC 处理器
    shortcuts.registerIpcHandlers(
      ipcMain,
      () => mainWindowModule.getMainWindow(),
      () => gameProcess,
      () => mainWindowModule.showAndFocusMainWindow()
    )

    // 从 SQLite 读取设置，根据 showWindowShortcutEnabled 决定是否注册 F2 快捷键
    const initializeShowWindowShortcut = async () => {
      try {
        const result = await sqlite.getSettingsFromSqlite()
        let shouldEnable = false
        let shortcutKey = 'F2'
        
        if (result && result.ok && result.settings) {
          shouldEnable = result.settings.showWindowShortcutEnabled === true
          shortcutKey = result.settings.showWindowShortcut || 'F2'
          console.log('[main] 从设置读取的 showWindowShortcutEnabled:', shouldEnable)
        } else {
          console.log('[main] 未找到设置，默认不启用 F2 快捷键')
        }
        
        if (shouldEnable) {
          console.log('[main] 启用 F2 快捷键')
          shortcuts.updateShowWindowShortcut(
            shortcutKey,
            () => mainWindowModule.getMainWindow(),
            () => mainWindowModule.showAndFocusMainWindow()
          )
        } else {
          console.log('[main] 不启用 F2 快捷键')
          // 确保不注册任何快捷键
          shortcuts.updateShowWindowShortcut(
            '',
            () => mainWindowModule.getMainWindow(),
            () => mainWindowModule.showAndFocusMainWindow()
          )
        }
      } catch (error) {
        console.error('[main] 初始化 F2 快捷键失败:', error)
        // 出错时默认不启用
        shortcuts.updateShowWindowShortcut(
          '',
          () => mainWindowModule.getMainWindow(),
          () => mainWindowModule.showAndFocusMainWindow()
        )
      }
    }
    
    // 执行初始化
    initializeShowWindowShortcut()
    
    // 初始化自动更新
    autoUpdaterService.initAutoUpdater(
      autoUpdater,
      () => mainWindowModule.getMainWindow(),
      (options) => systemTray.displayBalloon(options),
      dialog,
      isDev
    )
    
    // 注册自动更新相关的 IPC 处理器
    autoUpdaterService.registerIpcHandlers(ipcMain, autoUpdater, isDev, () => mainWindowModule.getMainWindow())
    
    // 启动 HTTP API 服务器
    apiServer.startHttpServer()

    // 在 macOS 上，当单击 dock 图标并且没有其他窗口打开时，
    // 通常在应用程序中重新创建窗口
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      } else {
        // 如果窗口存在，显示并聚焦
        mainWindowModule.showAndFocusMainWindow()
      }
    })
  })
}

// 当所有窗口都被关闭时退出应用
app.on('window-all-closed', () => {
  // 在 macOS 上，除非用户用 Cmd + Q 确定地退出，
  // 否则绝大部分应用及其菜单栏会保持激活
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// 在这个文件中，你可以包含应用程序其余的主进程代码
// 也可以拆分成几个文件，然后用 require 导入

// 监听子进程崩溃（包括 GPU），记录并给出建议
app.on('child-process-gone', (event, details) => {
  if (details && details.type === 'GPU') {
    console.error('GPU process crashed:', details)
    const msg = '检测到 GPU 进程崩溃，已启用稳定化标志。如仍复现，可使用 GRM_DISABLE_GPU=1 重新启动以禁用 GPU。'
    const mainWindow = mainWindowModule.getMainWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('gpu-crashed', { message: msg, details })
    }
  }
})

// 安全相关：防止新窗口创建
app.on('web-contents-created', (event, contents) => {
  contents.on('new-window', (event, navigationUrl) => {
    event.preventDefault()
    // 可以在这里处理新窗口的创建逻辑
  })
})

// 对话框相关的 IPC 处理器已迁移到 js/ipc/dialog-handlers.js
// 在 app.whenReady() 中通过 dialogHandlers.registerIpcHandlers() 注册
// IPC 处理器已迁移：
// - select-executable-file
// - select-image-file
// - select-screenshot-image
// - select-folder
// - select-video-file
// - select-audio-file
// - select-novel-file

// IPC处理程序

// 视频窗口相关的 IPC 处理器已迁移到 js/window/video-window.js
// 在 app.whenReady() 中通过 videoWindowModule.registerIpcHandlers() 注册


// 游戏进程管理相关功能已迁移到 js/services/game-process.js
// 在 app.whenReady() 中通过 gameProcess.registerIpcHandlers() 注册

// 保留空的注释块以便查找相关代码位置
// IPC 处理器已迁移到 game-process.js:
// - launch-game
// - terminate-game
// - get-all-window-titles-by-pid

// 系统信息相关的 IPC 处理器已迁移到 js/ipc/system-handlers.js
// 在 app.whenReady() 中通过 systemHandlers.registerIpcHandlers() 注册
// IPC 处理器已迁移：
// - get-app-version
// - get-system-info
// - get-disk-info
// - get-disk-type-by-path
// - show-notification
// - open-external

// 获取所有物理磁盘信息（已迁移到 system-handlers.js）

// 截图功能已迁移到 js/services/screenshot.js
// 在 app.whenReady() 中通过 screenshot.registerIpcHandlers() 注册

// IPC 处理器已迁移到 screenshot.js:
// - take-screenshot
// - get-screenshots-directory
// - set-screenshots-directory
// - get-available-windows
// - get-active-window

// 获取存档文件夹目录
// 设置相关的 IPC 处理器已迁移到 js/ipc/settings-handlers.js
// 在 app.whenReady() 中通过 settingsHandlers.registerIpcHandlers() 注册
// IPC 处理器已迁移：
// - get-save-data-directory
// - set-save-data-directory
// - set-auto-start
// - get-auto-start

// 设置存档文件夹目录（已迁移到 settings-handlers.js）



// 快捷键管理相关功能已迁移到 js/services/shortcuts.js
// 在 app.whenReady() 中通过 shortcuts.registerIpcHandlers() 注册

// IPC 处理器已迁移到 shortcuts.js:
// - update-global-shortcut
// - check-global-shortcut-available
// - set-safety-key

// minimizeWindowByPID 函数已迁移到 js/utils/windows-utils.js
// 使用 windowsUtils.minimizeWindowByPID()

// minimizeAllGameWindows 函数已迁移到 js/services/game-process.js
// 使用 gameProcess.minimizeAllGameWindows()



// 文件操作相关的 IPC 处理器已迁移到 js/ipc/file-handlers.js
// 在 app.whenReady() 中通过 fileHandlers.registerIpcHandlers() 注册
// IPC 处理器已迁移：
// - write-json-file
// - read-json-file
// - delete-file
// - ensure-directory
// - write-file
// - save-thumbnail
// - list-files
// - get-file-stats
// - read-text-file
// - open-file-folder
// - check-file-exists
// - get-folder-size
// - list-image-files
// - backup-save-data-directory







// 系统托盘相关的IPC处理程序已迁移到 js/tray/system-tray.js
// 在 app.whenReady() 中通过 systemTray.registerIpcHandlers() 注册

// 应用退出时注销快捷键和销毁托盘
app.on('will-quit', () => {
  shortcuts.unregisterAllShortcuts()
  // 销毁系统托盘
  systemTray.destroyTray()
  // 关闭 HTTP 服务器
  apiServer.stopHttpServer()
})

// 自动更新相关功能已迁移到 js/services/auto-updater.js
// 在 app.whenReady() 中通过 autoUpdaterService.initAutoUpdater() 和 autoUpdaterService.registerIpcHandlers() 初始化

// IPC 处理器已迁移到 auto-updater.js:
// - check-for-updates
// - quit-and-install
