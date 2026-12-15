/**
 * 网站截图与可打开性检测。
 * 用一个隐藏的 BrowserWindow 打开网址，等页面渲染完后 capturePage() 截首屏；
 * 加载失败、HTTP 错误或超时都算打不开。截图可以顺手缩成封面写进 Website/Covers。
 */
const fs = require('fs')
const path = require('path')
const { shrinkCoverImage } = require('../utils/cover-image')

/** 截图视口尺寸。16:9，和网站卡片封面比例一致 */
const VIEW_WIDTH = 1280
const VIEW_HEIGHT = 720
/** 和软件内打开网站共用会话，登录状态和 cookie 通用 */
const WEBSITE_PARTITION = 'persist:websites'
/** 站点常拦带 Electron 字样的 UA，这里装成普通 Chrome */
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
/** did-finish-load 之后再等一会，让图片和字体画出来 */
const POST_LOAD_DELAY_MS = 900
/** dom-ready 之后最多再等这么久就截图，有的页面迟迟不发 did-finish-load */
const DOM_READY_DELAY_MS = 2400
/** 单个网站最多等多久 */
const DEFAULT_TIMEOUT_MS = 15000
/** capturePage 偶发 "Current display surface not available for capture"，隔一会重试 */
const CAPTURE_RETRIES = 4
const CAPTURE_RETRY_DELAY_MS = 500
/** 同时最多开几个隐藏窗口 */
const MAX_ACTIVE = 4

/** 正在截图的隐藏窗口 */
const activeWindows = new Set()

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

/**
 * 规整网址：去掉首尾空白，没写协议时补 https://，只接受 http/https。
 * 无效时返回 null。
 * @param {unknown} raw 用户填的或存档里的网址
 * @returns {string | null}
 */
function normalizeWebsiteUrl(raw) {
  let text = String(raw == null ? '' : raw).trim()
  if (!text) return null
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) text = 'https://' + text
  try {
    const parsed = new URL(text)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname) return null
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * 把截出来的 PNG 缩成封面，写进 <saveDataDir>/<typeDir>/Covers/。
 * 文件名和 saveCoverFromDataUrl 保持同一种格式：<资源id>_<时间戳>.<扩展名>。
 * 返回相对 SaveData 的路径（用正斜杠），可直接写进 coverPath。
 * @param {Buffer} pngBuffer capturePage 得到的 PNG
 * @param {string} saveDataDir 存档目录
 * @param {string} resourceId 资源 ID
 * @param {string} [typeDir] 资源类型目录名，默认 Website
 * @returns {string}
 */
function saveScreenshotCover(pngBuffer, saveDataDir, resourceId, typeDir = 'Website') {
  if (!pngBuffer || !pngBuffer.length) throw new Error('截图内容为空')
  if (!saveDataDir) throw new Error('缺少存档目录')
  const safeId = String(resourceId == null ? '' : resourceId).trim().replace(/[\\/:*?"<>|]/g, '_')
  if (!safeId) throw new Error('缺少资源 ID')

  const coverDir = path.join(saveDataDir, typeDir, 'Covers')
  fs.mkdirSync(coverDir, { recursive: true })

  let buffer = pngBuffer
  let ext = '.png'
  const shrunk = shrinkCoverImage(pngBuffer, { sourcePath: 'cover.png' })
  if (shrunk) {
    buffer = shrunk.buffer
    ext = shrunk.ext
  }

  const fileName = `${safeId}_${Date.now()}${ext}`
  fs.writeFileSync(path.join(coverDir, fileName), buffer)
  return `${typeDir}/Covers/${fileName}`
}

/**
 * 截图，画面还没准备好（页面二次跳转）时报错就等一会再试。
 */
async function captureWithRetry(webContents, attempts, interval) {
  let lastError = ''
  for (let i = 0; i < attempts; i++) {
    try {
      const image = await webContents.capturePage()
      if (image && !image.isEmpty()) return { image }
    } catch (error) {
      lastError = (error && error.message) || String(error)
    }
    if (i < attempts - 1) await delay(interval)
  }
  return { error: lastError || 'empty' }
}

/**
 * 打开一个网址并截首屏。
 * @param {string} rawUrl 网址
 * @param {{ timeoutMs?: number, postLoadDelayMs?: number, domReadyDelayMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, png?: Buffer, finalUrl?: string, title?: string, elapsedMs: number, reason?: string, errorCode?: number, errorDesc?: string }>}
 */
function captureWebsite(rawUrl, options = {}) {
  const startedAt = Date.now()
  const url = normalizeWebsiteUrl(rawUrl)
  if (!url) {
    return Promise.resolve({ ok: false, reason: 'invalid-url', errorDesc: '不是有效的网页地址', elapsedMs: 0 })
  }

  const { BrowserWindow } = require('electron')
  const timeoutMs = clampNumber(options.timeoutMs, 3000, 60000, DEFAULT_TIMEOUT_MS)
  const postLoadDelayMs = clampNumber(options.postLoadDelayMs, 0, 10000, POST_LOAD_DELAY_MS)
  const domReadyDelayMs = clampNumber(options.domReadyDelayMs, 0, 10000, DOM_READY_DELAY_MS)

  return new Promise((resolve) => {
    let settled = false
    let finishTimer = null
    let hardTimer = null
    /** 最后一个主文档响应的 HTTP 状态码。0 表示还没拿到 */
    let lastHttpCode = 0
    let win = null

    const elapsed = () => Date.now() - startedAt

    const cleanup = () => {
      clearTimeout(finishTimer)
      clearTimeout(hardTimer)
      if (win) activeWindows.delete(win)
    }

    /**
     * 收尾：失败结果直接返回；成功路径在这里检查 HTTP 状态并截图。
     * @param {{ reason: string, errorCode?: number, errorDesc?: string } | null} failure 已知的失败原因，null 表示正常截图
     */
    const finish = async (failure) => {
      if (settled) return
      settled = true
      cleanup()

      let result
      try {
        if (failure) {
          result = { ok: false, ...failure, elapsedMs: elapsed() }
        } else if (lastHttpCode >= 400) {
          result = { ok: false, reason: 'http-error', errorCode: lastHttpCode, errorDesc: `HTTP ${lastHttpCode}`, elapsedMs: elapsed() }
        } else {
          const captured = await captureWithRetry(win.webContents, CAPTURE_RETRIES, CAPTURE_RETRY_DELAY_MS)
          if (captured.image) {
            result = {
              ok: true,
              png: captured.image.toPNG(),
              finalUrl: win.webContents.getURL() || url,
              title: win.webContents.getTitle() || '',
              elapsedMs: elapsed()
            }
          } else {
            result = { ok: false, reason: 'capture-failed', errorDesc: captured.error || '页面没有截出画面', elapsedMs: elapsed() }
          }
        }
      } catch (error) {
        result = { ok: false, reason: 'capture-failed', errorDesc: (error && error.message) || String(error), elapsedMs: elapsed() }
      }

      // 隐藏窗口销毁后让出一小会，避免截图还在收尾时把渲染进程拆掉
      await delay(30)
      try {
        if (win && !win.isDestroyed()) win.destroy()
      } catch {}
      resolve(result)
    }

    const scheduleFinish = (ms) => {
      if (settled) return
      if (finishTimer) clearTimeout(finishTimer)
      finishTimer = setTimeout(() => { finish(null) }, ms)
    }

    try {
      win = new BrowserWindow({
        show: false,
        width: VIEW_WIDTH,
        height: VIEW_HEIGHT,
        useContentSize: true,
        skipTaskbar: true,
        webPreferences: {
          partition: WEBSITE_PARTITION,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          spellcheck: false
        }
      })
    } catch (error) {
      resolve({ ok: false, reason: 'window-failed', errorDesc: (error && error.message) || String(error), elapsedMs: elapsed() })
      return
    }
    activeWindows.add(win)

    const wc = win.webContents
    wc.setAudioMuted(true)
    wc.setUserAgent(CHROME_UA)
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))

    wc.on('did-navigate', (event, navUrl, httpCode) => {
      if (httpCode) lastHttpCode = httpCode
    })
    wc.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return
      // -3 是 ERR_ABORTED：重定向或页面自己又跳转时打断旧导航，属于正常现象
      if (errorCode === -3) return
      finish({ reason: errorCode === -7 ? 'timeout' : 'load-failed', errorCode, errorDesc: errorDescription || `ERR ${errorCode}` })
    })
    wc.on('render-process-gone', (event, details) => {
      finish({ reason: 'crashed', errorDesc: (details && details.reason) || 'crashed' })
    })
    wc.on('dom-ready', () => scheduleFinish(domReadyDelayMs))
    wc.on('did-finish-load', () => scheduleFinish(postLoadDelayMs))
    hardTimer = setTimeout(() => {
      finish({ reason: 'timeout', errorDesc: '打开超时' })
    }, timeoutMs)

    wc.loadURL(url).catch((error) => {
      const message = (error && error.message) || String(error)
      // 跳转引起的 ERR_ABORTED 不算失败
      if (message.includes('ERR_ABORTED')) return
      finish({ reason: 'load-failed', errorDesc: message })
    })
  })
}

/**
 * 注册网站截图相关的 IPC。
 * @param {import('electron').IpcMain} ipcMain
 */
function registerIpcHandlers(ipcMain) {
  ipcMain.handle('website-capture', async (event, payload = {}) => {
    const { url, saveDataDir, resourceId, timeoutMs } = payload || {}
    if (activeWindows.size >= MAX_ACTIVE) {
      return { ok: false, reason: 'busy', errorDesc: '同时进行的截图太多', elapsedMs: 0 }
    }

    const result = await captureWebsite(url, { timeoutMs })
    if (!result.ok) return result

    // 没给存档位置时只把图带回去（调试/预览用）
    if (!saveDataDir || !resourceId) {
      return {
        ok: true,
        coverPath: '',
        dataUrl: 'data:image/png;base64,' + result.png.toString('base64'),
        finalUrl: result.finalUrl,
        title: result.title,
        elapsedMs: result.elapsedMs
      }
    }

    try {
      const coverPath = saveScreenshotCover(result.png, saveDataDir, resourceId)
      return { ok: true, coverPath, finalUrl: result.finalUrl, title: result.title, elapsedMs: result.elapsedMs }
    } catch (error) {
      return { ok: false, reason: 'save-failed', errorDesc: (error && error.message) || String(error), elapsedMs: result.elapsedMs }
    }
  })
}

module.exports = {
  captureWebsite,
  normalizeWebsiteUrl,
  saveScreenshotCover,
  registerIpcHandlers,
  VIEW_WIDTH,
  VIEW_HEIGHT,
  DEFAULT_TIMEOUT_MS
}