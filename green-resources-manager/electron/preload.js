const { contextBridge, ipcRenderer } = require('electron')

// 暴露安全的API给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
  // 系统信息
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  listLogicalDrives: () => ipcRenderer.invoke('list-logical-drives'),
  
  // 窗口控制
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  maximizeWindow: () => ipcRenderer.invoke('maximize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  
  // 窗口内容控制
  reloadWindow: () => ipcRenderer.invoke('reload-window'),
  forceReloadWindow: () => ipcRenderer.invoke('force-reload-window'),
  toggleDevTools: () => ipcRenderer.invoke('toggle-dev-tools'),
  setFullscreen: (fullscreen) => ipcRenderer.invoke('set-fullscreen', fullscreen),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  
  // 缩放控制
  setZoomLevel: (zoomLevel) => ipcRenderer.invoke('set-zoom-level', zoomLevel),
  getZoomLevel: () => ipcRenderer.invoke('get-zoom-level'),
  zoomIn: () => ipcRenderer.invoke('zoom-in'),
  zoomOut: () => ipcRenderer.invoke('zoom-out'),
  resetZoom: () => ipcRenderer.invoke('reset-zoom'),
  // 监听应用缩放变化（菜单/快捷键触发时由主进程发送，用于显示“缩放至 XX%”提示）
  onAppZoomChanged: (callback) => {
    const fn = (event, data) => callback(data)
    ipcRenderer.on('app-zoom-changed', fn)
    return () => ipcRenderer.removeListener('app-zoom-changed', fn)
  },
  
  // 文件操作（已移除 openFile 和 saveFile，因为 electron.js 中没有对应的 IPC 处理程序）
  
  // JSON 文件操作
  writeJsonFile: (filePath, data) => ipcRenderer.invoke('write-json-file', filePath, data),
  readJsonFile: (filePath) => ipcRenderer.invoke('read-json-file', filePath),
  deleteFile: (filePath) => ipcRenderer.invoke('delete-file', filePath),
  deleteDirectory: (dirPath) => ipcRenderer.invoke('delete-directory', dirPath),
  ensureDirectory: (dirPath) => ipcRenderer.invoke('ensure-directory', dirPath),
  renameFolder: (oldPath, newPath) => ipcRenderer.invoke('rename-folder', oldPath, newPath),
  
  // 文件操作
  writeFile: (filePath, buffer) => ipcRenderer.invoke('write-file', filePath, buffer),
  saveThumbnail: (filePath, dataUrl) => ipcRenderer.invoke('save-thumbnail', filePath, dataUrl),
  getFileStats: (filePath) => ipcRenderer.invoke('get-file-stats', filePath),
  listFiles: (dirPath) => ipcRenderer.invoke('list-files', dirPath),
  /** 读取 exe 版本信息里的产品名。用来辨认 Kirikiri Z，不看文件名。 */
  getFileProductName: (filePath) => ipcRenderer.invoke('get-file-product-name', filePath),
  searchMatchingFiles: (rootDir, extensions, options) => ipcRenderer.invoke('search-matching-files', rootDir, extensions, options),
  
  // 伪装图片功能
  readDisguiseImages: () => ipcRenderer.invoke('read-disguise-images'),
  /** 伪装图片文件夹。不存在时主进程会先创建。 */
  getDisguiseDirectory: () => ipcRenderer.invoke('get-disguise-directory'),
  getAppRootPath: () => ipcRenderer.invoke('get-app-root-path'),

  // 创意工坊公共目录
  workshopGetRegistry: (force = false) => ipcRenderer.invoke('workshop-get-registry', force),
  workshopInstallMod: (payload) => ipcRenderer.invoke('workshop-install-mod', payload),
  workshopUninstallMod: (id) => ipcRenderer.invoke('workshop-uninstall-mod', id),
  workshopGetInstalled: () => ipcRenderer.invoke('workshop-get-installed'),
  workshopCheckUpdates: () => ipcRenderer.invoke('workshop-check-updates'),
  
  // 文件选择对话框
  selectExecutableFile: () => ipcRenderer.invoke('select-executable-file'),
  detectLocaleEmulator: () => ipcRenderer.invoke('detect-locale-emulator'),
  selectImageFile: (defaultPath) => ipcRenderer.invoke('select-image-file', defaultPath),
  selectScreenshotImage: (screenshotDir) => ipcRenderer.invoke('select-screenshot-image', screenshotDir),
  selectVideoFile: () => ipcRenderer.invoke('select-video-file'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  // 根据过滤器数组选择文件（统一入口）
  selectFileWithExtensions: (filters, defaultPath, title) => ipcRenderer.invoke('select-file-with-extensions', filters, defaultPath, title),
  listImageFiles: (folderPath, options) => ipcRenderer.invoke('list-image-files', folderPath, options),
  listImageFilesBatch: (folderPaths, options) => ipcRenderer.invoke('list-image-files-batch', folderPaths, options),
  listImageFilesInArchive: (archivePath) => ipcRenderer.invoke('list-image-files-in-archive', archivePath),
  getFolderSize: (filePath) => ipcRenderer.invoke('get-folder-size', filePath),
  checkFileExists: (filePath) => ipcRenderer.invoke('check-file-exists', filePath),
  checkFileExistsBatch: (filePaths) => ipcRenderer.invoke('check-file-exists-batch', filePaths),
  generateThumbnail: (filePath, maxWidth, maxHeight) => ipcRenderer.invoke('generate-thumbnail', filePath, maxWidth, maxHeight),
  computeResourceFingerprint: (filePath, kind) => ipcRenderer.invoke('compute-resource-fingerprint', filePath, kind),
  findRelocatedResource: (oldPath, fingerprint, allowPageCountOnly) => ipcRenderer.invoke('find-relocated-resource', oldPath, fingerprint, allowPageCountOnly),
  writeResourceMarker: (payload) => ipcRenderer.invoke('write-resource-marker', payload),
  listResourceMarkers: (filePath) => ipcRenderer.invoke('list-resource-markers', filePath),
  findResourceMarkerLocation: (resourceId, oldPath) => ipcRenderer.invoke('find-resource-marker-location', resourceId, oldPath),
  
  // 文件URL处理
  getFileUrl: (filePath) => ipcRenderer.invoke('get-file-url', filePath),
  /** 探测 OneDrive 文件夹，以及云存档开关现在是否打开 */
  onedriveStatus: () => ipcRenderer.invoke('onedrive-status'),
  /** 立刻把存档数据库复制到 OneDrive */
  onedriveSyncNow: () => ipcRenderer.invoke('onedrive-sync-now'),
  /** 打开 OneDrive 里的云存档文件夹 */
  onedriveOpenFolder: () => ipcRenderer.invoke('onedrive-open-folder'),
  // 将本地文件读为 data:URL（用于在 http 源下安全显示本地图片）
  readFileAsDataUrl: (filePath) => ipcRenderer.invoke('read-file-as-data-url', filePath),
  openExternal: (filePath) => ipcRenderer.invoke('open-external', filePath),
  /** 用指定的可执行文件打开一个本地文件，例如用外部阅读器打开 cbr/cbz */
  openFileWithProgram: (programPath, filePath) => ipcRenderer.invoke('open-file-with-program', programPath, filePath),
  
  // 游戏启动
  launchGame: (executablePath, gameName) => ipcRenderer.invoke('launch-game', executablePath, gameName),
  // 使用转区工具启动游戏（LEProc -run）
  launchGameWithLocale: (localeEmulatorPath, executablePath, gameName) => ipcRenderer.invoke('launch-game-with-locale', localeEmulatorPath, executablePath, gameName),
  // 强制结束游戏
  terminateGame: (executablePath, gameName) => ipcRenderer.invoke('terminate-game', executablePath, gameName),
  // 通过 PID 获取所有窗口标题
  getAllWindowTitlesByPID: (pid) => ipcRenderer.invoke('get-all-window-titles-by-pid', pid),
  
  // 系统信息
  getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
  
  // 磁盘信息
  getDiskInfo: () => ipcRenderer.invoke('get-disk-info'),
  getDiskTypeByPath: (filePath) => ipcRenderer.invoke('get-disk-type-by-path', filePath),
  getLogicalDrivesInfo: () => ipcRenderer.invoke('get-logical-drives-info'),

  // SQLite demo 数据（数据库页面展示）
  sqliteGetAllTablesData: () => ipcRenderer.invoke('sqlite-get-all-tables-data'),
  // 从数据库读取页面数据
  sqliteGetPageData: (pageId) => ipcRenderer.invoke('sqlite-get-page-data', pageId),
  // 保存资源到数据库
  sqliteSaveResource: (resourceType, resource) => ipcRenderer.invoke('sqlite-save-resource', resourceType, resource),
  // 添加资源到页面索引
  sqliteAddResourceToPage: (pageId, resourceType, resourceId) => ipcRenderer.invoke('sqlite-add-resource-to-page', pageId, resourceType, resourceId),
  // 保存页面资源（批量）
  sqliteSavePageResources: (pageId, resources) => ipcRenderer.invoke('sqlite-save-page-resources', pageId, resources),
  // 增量保存资源正文（不动页面索引），用于改星级、计数、访问记录等
  sqliteUpsertPageResources: (pageId, resources) => ipcRenderer.invoke('sqlite-upsert-page-resources', pageId, resources),
  // 从数据库删除资源
  sqliteDeleteResource: (tableName, resourceId) => ipcRenderer.invoke('sqlite-delete-resource', tableName, resourceId),
  // 删除页面名单，资源正文保留
  sqliteDeletePageData: (pageId) => ipcRenderer.invoke('sqlite-delete-page-data', pageId),
  // 按文件路径查找已经入库的资源，供别的页面接上同一条记录
  sqliteFindResourceByPath: (filePath) => ipcRenderer.invoke('sqlite-find-resource-by-path', filePath),
  // 按资源 ID 查找已经入库的资源，供导入时更新旧记录的路径
  sqliteFindResourceById: (resourceId) => ipcRenderer.invoke('sqlite-find-resource-by-id', resourceId),
  // 将旧格式 SQL 迁移为 id+jsonData 格式
  sqliteMigrateToJsonFormat: () => ipcRenderer.invoke('sqlite-migrate-to-json-format'),
  // 从 JSON 迁移成就数据到 SQLite
  sqliteMigrateAchievements: (customSaveDataPath) => ipcRenderer.invoke('sqlite-migrate-achievements', customSaveDataPath),
  // 从 JSON 迁移设置数据到 SQLite
  sqliteMigrateSettings: (customSaveDataPath) => ipcRenderer.invoke('sqlite-migrate-settings', customSaveDataPath),
  // 从 SQLite 读取设置数据
  sqliteGetSettings: () => ipcRenderer.invoke('sqlite-get-settings'),
  // 保存设置数据到 SQLite
  sqliteSaveSettings: (settings) => ipcRenderer.invoke('sqlite-save-settings', settings),
  // 从 JSON 迁移用户数据到 SQLite
  sqliteMigrateUser: (customSaveDataPath) => ipcRenderer.invoke('sqlite-migrate-user', customSaveDataPath),
  // 从 SQLite 读取用户数据
  sqliteGetUser: () => ipcRenderer.invoke('sqlite-get-user'),
  // 保存用户数据到 SQLite
  sqliteSaveUser: (user) => ipcRenderer.invoke('sqlite-save-user', user),

  // ===== 标签索引（Tag Index）=====
  // 批量查询页面各字段的标签候选：queries=[{key, resourceType, field}]
  tagIndexGetByFields: (queries) => ipcRenderer.invoke('tag-index-get-by-fields', queries),
  // 单字段候选（搜索/分页）
  tagIndexGetByField: (resourceType, field, options) => ipcRenderer.invoke('tag-index-get-by-field', resourceType, field, options),
  // 查询标签引用的资源
  tagIndexGetRefs: (resourceType, field, tagNorm, options) => ipcRenderer.invoke('tag-index-get-refs', resourceType, field, tagNorm, options),
  // 标签管理列表（unusedOnly/duplicatesOnly）
  tagIndexList: (resourceType, field, options) => ipcRenderer.invoke('tag-index-list', resourceType, field, options),
  // 重命名 / 合并 / 删除标签
  tagIndexRename: (resourceType, field, sourceNorm, targetName) => ipcRenderer.invoke('tag-index-rename', resourceType, field, sourceNorm, targetName),
  tagIndexMerge: (resourceType, field, sourceNorms, targetName) => ipcRenderer.invoke('tag-index-merge', resourceType, field, sourceNorms, targetName),
  tagIndexRemove: (resourceType, field, tagNorm) => ipcRenderer.invoke('tag-index-remove', resourceType, field, tagNorm),
  // 全量重建索引
  tagIndexRebuild: () => ipcRenderer.invoke('tag-index-rebuild'),
  // 监听标签变更（单资源增删改的增量事件 / 批量失效）
  onTagsChanged: (callback) => {
    const fn = (event, data) => callback(data)
    ipcRenderer.on('tags:changed', fn)
    return () => ipcRenderer.removeListener('tags:changed', fn)
  },
  // 监听标签全量刷新（重命名/合并/删除/重建后）
  onTagsRebuilt: (callback) => {
    const fn = (event, data) => callback(data)
    ipcRenderer.on('tags:rebuilt', fn)
    return () => ipcRenderer.removeListener('tags:rebuilt', fn)
  },
  
  // 刮削库数据库操作
  scraperDbImport: (scrapableFieldsByTable, sourceDbPath) => ipcRenderer.invoke('scraper-db-import', scrapableFieldsByTable, sourceDbPath),
  scraperDbGetAll: () => ipcRenderer.invoke('scraper-db-get-all'),
  scraperDbClear: () => ipcRenderer.invoke('scraper-db-clear'),
  scraperDbSearch: (sourceTable, name, resourcePath) => ipcRenderer.invoke('scraper-db-search', sourceTable, name, resourcePath),
  scraperDbApply: (sourceTable, mainResourceId, jsonData) => ipcRenderer.invoke('scraper-db-apply', sourceTable, mainResourceId, jsonData),
  scraperDbReadExternal: (dbPath) => ipcRenderer.invoke('scraper-db-read-external', dbPath),
  scraperDbMerge: (overwrites, adds) => ipcRenderer.invoke('scraper-db-merge', overwrites, adds),
  
  // 获取文件图标
  getFileIcon: (filePath, size) => ipcRenderer.invoke('get-file-icon', filePath, size),
  
  // 检测 WinRAR 是否已安装
  checkWinRARInstalled: () => ipcRenderer.invoke('check-winrar-installed'),
  
  // 解压压缩包文件
  extractArchive: (archivePath, outputDir, password) => ipcRenderer.invoke('extract-archive', archivePath, outputDir, password),
  
  // 测试压缩包密码（不实际解压，只验证密码）
  testArchivePassword: (archivePath, password) => ipcRenderer.invoke('test-archive-password', archivePath, password),
  
  // 压缩文件或文件夹
  compressFile: (sourcePath, archivePath) => ipcRenderer.invoke('compress-file', sourcePath, archivePath),
  
  // 读取常用密码列表
  readArchivePasswords: () => ipcRenderer.invoke('read-archive-passwords'),
  
  // 写入密码列表到文件
  writeArchivePasswords: (passwords) => ipcRenderer.invoke('write-archive-passwords', passwords),

  // 资源管理器右键「解压到此处」
  getShellExtractMenu: () => ipcRenderer.invoke('get-shell-extract-menu'),
  setShellExtractMenu: (enabled) => ipcRenderer.invoke('set-shell-extract-menu', enabled),

  // 通知
  showNotification: (title, body) => ipcRenderer.invoke('show-notification', title, body),
  
  // 截图功能
  takeScreenshot: (directory, format, quality, runningGameNames) => ipcRenderer.invoke('take-screenshot', directory, format, quality, runningGameNames),
  getScreenshotsDirectory: () => ipcRenderer.invoke('get-screenshots-directory'),
  setScreenshotsDirectory: () => ipcRenderer.invoke('set-screenshots-directory'),
  
  // 存档文件夹功能
  getSaveLocation: () => ipcRenderer.invoke('get-save-location'),
  setSaveLocation: (saveDataPath) => ipcRenderer.invoke('set-save-location', saveDataPath),
  getSaveDataDirectory: () => ipcRenderer.invoke('get-save-data-directory'),
  setSaveDataDirectory: () => ipcRenderer.invoke('set-save-data-directory'),
  
  openFolder: (filePath) => ipcRenderer.invoke('open-folder', filePath),
  /** 用系统文件管理器打开某一份 AI Skill 的文件夹。 */
  openAiHandbook: (skillName) => ipcRenderer.invoke('open-ai-handbook', skillName),
  getAvailableWindows: () => ipcRenderer.invoke('get-available-windows'),
  getActiveWindow: () => ipcRenderer.invoke('get-active-window'),
  updateGlobalShortcut: (newKey) => ipcRenderer.invoke('update-global-shortcut', newKey),
  checkGlobalShortcutAvailable: (key) => ipcRenderer.invoke('check-global-shortcut-available', key),
  updateShowWindowShortcut: (newKey) => ipcRenderer.invoke('update-show-window-shortcut', newKey),
  
  // 选择音频文件
  selectAudioFile: () => ipcRenderer.invoke('select-audio-file'),
  
  // 选择小说文件
  selectNovelFile: () => ipcRenderer.invoke('select-novel-file'),
  
  // 读取文本文件内容
  readTextFile: (filePath, encoding) => ipcRenderer.invoke('read-text-file', filePath, encoding),
  // 读取音频同目录下的同名 .lrc 歌词
  readAudioLyrics: (audioPath) => ipcRenderer.invoke('read-audio-lyrics', audioPath),
  // 只统计小说字数，不把整本书内容传回页面
  countNovelWords: (filePath) => ipcRenderer.invoke('count-novel-words', filePath),
  
  // 打开文件所在文件夹
  openFileFolder: (filePath) => ipcRenderer.invoke('open-file-folder', filePath),
  
  // 打开视频播放窗口
  openVideoWindow: (filePath, options) => ipcRenderer.invoke('open-video-window', filePath, options),
  
  // 开机自启功能
  setAutoStart: (enabled) => ipcRenderer.invoke('set-auto-start', enabled),
  getAutoStart: () => ipcRenderer.invoke('get-auto-start'),
  
  // 系统托盘功能
  createTray: () => ipcRenderer.invoke('create-tray'),
  destroyTray: () => ipcRenderer.invoke('destroy-tray'),
  setTrayTooltip: (tooltip) => ipcRenderer.invoke('set-tray-tooltip', tooltip),
  setTrayContextMenu: (menuTemplate) => ipcRenderer.invoke('set-tray-context-menu', menuTemplate),
  minimizeToTray: () => ipcRenderer.invoke('minimize-to-tray'),
  restoreFromTray: () => ipcRenderer.invoke('restore-from-tray'),
  setMinimizeToTray: (enabled) => ipcRenderer.invoke('set-minimize-to-tray', enabled),
  getMinimizeToTray: () => ipcRenderer.invoke('get-minimize-to-tray'),
  
  // 自动更新功能
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  quitAndInstall: () => ipcRenderer.invoke('quit-and-install'),
  
  // 监听事件
  onMenuAction: (callback) => ipcRenderer.on('menu-action', callback),
  onAppUpdate: (callback) => ipcRenderer.on('app-update', callback),
  onGameProcessEnded: (callback) => ipcRenderer.on('game-process-ended', callback),
  onGlobalScreenshotTrigger: (callback) => ipcRenderer.on('global-screenshot-trigger', callback),
  onFlashPlayerError: (callback) => ipcRenderer.on('flash-player-error', callback),
  
  // 移除事件监听器
  removeGlobalScreenshotListener: () => ipcRenderer.removeAllListeners('global-screenshot-trigger'),
  removeFlashPlayerErrorListener: () => ipcRenderer.removeAllListeners('flash-player-error'),
  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel),
  
  // 自动更新事件监听
  onUpdateChecking: (callback) => ipcRenderer.on('update-checking', callback),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', callback),
  onUpdateNotAvailable: (callback) => ipcRenderer.on('update-not-available', callback),
  onUpdateError: (callback) => ipcRenderer.on('update-error', callback),
  
  // 安全键功能
  setSafetyKey: (enabled, url, shortcut) => ipcRenderer.invoke('set-safety-key', enabled, url, shortcut),
  onSafetyKeyTriggered: (callback) => ipcRenderer.on('safety-key-triggered', callback),
  
  // 备份整个存档目录
  backupSaveDataDirectory: (saveDataDir, maxBackups) => ipcRenderer.invoke('backup-save-data-directory', saveDataDir, maxBackups),
  /** 当前存档的自动备份目录。目录不存在时会先创建。 */
  getSaveBackupDirectory: () => ipcRenderer.invoke('get-save-backup-directory'),
  
  // 封面管理
  saveCoverToFolder: (sourceImagePath, saveDataDir, resourceType, resourceId) => ipcRenderer.invoke('save-cover-to-folder', sourceImagePath, saveDataDir, resourceType, resourceId),
  saveCoverFromDataUrl: (dataUrl, saveDataDir, resourceType, resourceId) => ipcRenderer.invoke('save-cover-from-dataurl', dataUrl, saveDataDir, resourceType, resourceId),
  getCoverFullPath: (coverPath, saveDataDir) => ipcRenderer.invoke('get-cover-full-path', coverPath, saveDataDir),
  // 网站截图：隐藏窗口打开网页截首屏，能截到时直接存进 Website/Covers 并返回相对路径
  captureWebsite: (payload) => ipcRenderer.invoke('website-capture', payload),
  
  // 桌宠功能
  showPetWindow: () => ipcRenderer.invoke('show-pet-window'),
  hidePetWindow: () => ipcRenderer.invoke('hide-pet-window'),
  togglePetWindow: () => ipcRenderer.invoke('toggle-pet-window'),
  isPetWindowVisible: () => ipcRenderer.invoke('is-pet-window-visible'),
  getPetWindowPosition: () => ipcRenderer.invoke('get-pet-window-position'),
  movePetWindow: (x, y) => ipcRenderer.invoke('move-pet-window', x, y),
  resizePetWindow: (width, height) => ipcRenderer.invoke('resize-pet-window', width, height),
  getPetAffection: () => ipcRenderer.invoke('get-pet-affection'),
  savePetAffection: (affection) => ipcRenderer.invoke('save-pet-affection', affection),
  getPetData: () => ipcRenderer.invoke('get-pet-data'),
  savePetData: (data) => ipcRenderer.invoke('save-pet-data', data),
  // 桌宠窗口缩放
  setPetWindowZoom: (zoomLevel) => ipcRenderer.invoke('set-pet-window-zoom', zoomLevel),
  getPetWindowZoom: () => ipcRenderer.invoke('get-pet-window-zoom'),
  adjustPetWindowZoom: (delta) => ipcRenderer.invoke('adjust-pet-window-zoom', delta),
  // 获取游戏数据（用于收益页面）
  getPetGamesData: () => ipcRenderer.invoke('get-pet-games-data'),
  
  // 标签页管理
  tabCreate: (options) => ipcRenderer.invoke('tab-create', options),
  // 底部播放条的实际高度。0 表示没有播放条，标签页铺满窗口。
  tabSetAudioPlayerHeight: (height) => ipcRenderer.invoke('tab-set-audio-player-height', height),
  tabClose: (tabId) => ipcRenderer.invoke('tab-close', { tabId }),
  tabActivate: (tabId) => ipcRenderer.invoke('tab-activate', { tabId }),
  tabGetAll: () => ipcRenderer.invoke('tab-get-all'),
  tabNavigate: (tabId, url) => ipcRenderer.invoke('tab-navigate', { tabId, url }),
  // 在新标签页中打开漫画阅读器，传入 path（资源路径）与 title（资源名称）
  tabOpenComicViewer: (path, title, theme) => ipcRenderer.invoke('tab-open-comic-viewer', { path, title, theme }),
  // 在新标签页中打开小说阅读器，传入 path（文件路径）、title（资源名称）与 fileType（txt/pdf/epub）
  tabOpenNovelViewer: (path, title, fileType) => ipcRenderer.invoke('tab-open-novel-viewer', { path, title, fileType }),
  // 在新标签页中打开视频播放器，传入 path（视频文件路径）与 title（视频名称）
  tabOpenVideoPlayer: (path, title) => ipcRenderer.invoke('tab-open-video-player', { path, title }),
  videoOpenSession: (request) => ipcRenderer.invoke('video-open-session', request),
  videoSeekSession: (request) => ipcRenderer.invoke('video-seek-session', request),
  videoEscalateSession: (request) => ipcRenderer.invoke('video-escalate-session', request),
  videoPauseSession: (request) => ipcRenderer.invoke('video-pause-session', request),
  videoCloseSession: (request) => ipcRenderer.invoke('video-close-session', request),
  videoScreenshot: (request) => ipcRenderer.invoke('video-screenshot', request),
  videoListSiblings: (filePath) => ipcRenderer.invoke('video-list-siblings', filePath),
  // 在新标签页中打开独立音乐播放器，传入 path、title、id、pageId（来源页面）与 theme
  tabOpenAudioPlayer: (payload) => ipcRenderer.invoke('tab-open-audio-player', payload),
  
  // 标签页事件监听
  onTabLoaded: (callback) => ipcRenderer.on('tab-loaded', (event, data) => callback(data)),
  onTabClosed: (callback) => ipcRenderer.on('tab-closed', (event, data) => callback(data)),
  onTabActivated: (callback) => ipcRenderer.on('tab-activated', (event, data) => callback(data)),
  onTabTitleUpdated: (callback) => ipcRenderer.on('tab-title-updated', (event, data) => callback(data))
})

// 监听来自主进程的消息
ipcRenderer.on('app-ready', () => {
  console.log('Electron应用已准备就绪')
})

// 监听窗口事件
window.addEventListener('DOMContentLoaded', () => {
  console.log('Vue应用已加载完成')
})
