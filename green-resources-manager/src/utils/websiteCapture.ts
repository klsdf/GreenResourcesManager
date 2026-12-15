/**
 * 网站截图与可打开性检测（渲染进程侧）。
 * 真正的打开网页、截图在 electron/services/website-screenshot.js 里做；
 * 这里只负责调用它，并把失败结果翻成能看懂的中文。
 */

/** 网站状态存档值：'' 未检测，'ok' 能打开，'broken' 打不开 */
export type WebsiteStatus = '' | 'ok' | 'broken'
export const WEBSITE_STATUS_OK: WebsiteStatus = 'ok'
export const WEBSITE_STATUS_BROKEN: WebsiteStatus = 'broken'

export interface WebsiteCaptureResult {
  ok: boolean
  /** 能打开时：截图已存成封面，这是相对 SaveData 的封面路径 */
  coverPath?: string
  dataUrl?: string
  finalUrl?: string
  title?: string
  elapsedMs?: number
  reason?: string
  errorCode?: number
  errorDesc?: string
}

/** Chromium 网络错误码对应的中文说明 */
const LOAD_ERROR_TEXT: Record<number, string> = {
  [-100]: '无法连接到这个网站',
  [-101]: '连接被重置',
  [-102]: '连接被拒绝',
  [-104]: '读取网站数据失败',
  [-105]: '找不到这个网址（域名无法解析）',
  [-106]: '网络不可用',
  [-107]: 'SSL 连接失败',
  [-109]: '找不到这个地址',
  [-118]: '连接超时',
  [-130]: '代理连接失败',
  [-137]: '域名解析失败',
  [-200]: '网站证书有问题',
  [-201]: '网站证书已过期',
  [-202]: '网站证书与域名不匹配',
  [-207]: '网站证书不受信任',
  [-501]: '网站证书不受信任'
}

/**
 * 把一次截图失败的结果翻成简短中文说明。
 */
export function describeWebsiteCaptureError(result: WebsiteCaptureResult | null | undefined): string {
  if (!result) return '网页打不开'
  switch (result.reason) {
    case 'invalid-url':
      return '不是有效的网址'
    case 'timeout':
      return '打开超时'
    case 'http-error':
      return result.errorCode ? `网页返回错误（HTTP ${result.errorCode}）` : '网页返回错误'
    case 'capture-failed':
      return '页面没能截出画面'
    case 'crashed':
      return '页面意外崩溃'
    case 'busy':
      return '同时截图的任务太多，请稍后再试'
    case 'save-failed':
      return result.errorDesc || '截图保存失败'
    case 'unsupported':
      return '当前环境不支持网页截图'
    case 'load-failed': {
      if (result.errorCode != null && LOAD_ERROR_TEXT[result.errorCode]) return LOAD_ERROR_TEXT[result.errorCode]
      return result.errorDesc || '网页打不开'
    }
    default:
      return result.errorDesc || '网页打不开'
  }
}

/** 详情面板里显示的网页状态文字 */
export function websiteStatusText(status: unknown): string {
  if (status === WEBSITE_STATUS_OK) return '✅ 能打开'
  if (status === WEBSITE_STATUS_BROKEN) return '⚠️ 打不开'
  return '未检测'
}

/**
 * 调主进程给一个网址截图并存成封面。
 * @param url 网页地址
 * @param resourceId 资源 ID（截图文件名用）
 * @param saveDataDir 存档目录（SaveData）
 */
export async function captureWebsiteCover(url: string, resourceId: string, saveDataDir: string): Promise<WebsiteCaptureResult> {
  const api = (window as any).electronAPI
  if (!api?.captureWebsite) {
    return { ok: false, reason: 'unsupported', errorDesc: '当前环境不支持网页截图' }
  }
  try {
    const result = await api.captureWebsite({ url, resourceId, saveDataDir })
    return result || { ok: false, reason: 'unknown' }
  } catch (error: any) {
    return { ok: false, reason: 'exception', errorDesc: error?.message || '截图时出错' }
  }
}