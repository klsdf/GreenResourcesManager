/**
 * 本机路径转成页面能直接加载的地址。
 *
 * img、video 的 src 按 URL 解析：路径里出现 # 或 ? 时，后半截会被当成片段或查询参数切掉，
 * 文件根本读不到，界面只留下占位图，控制台也不会报错。
 * 所以要把路径拆成一段一段分别编码，# 要变成 %23。
 */

/** 带协议的地址：http:、data:、blob:、archive:、file: 等。盘符 E: 不算。 */
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i

/** Windows 盘符开头：E: 或 E:/。 */
const DRIVE_PATTERN = /^[a-z]:(?:\/|$)/i

/**
 * 把本机文件路径转成 file:// 地址。
 * 已经带协议的地址、页面相对路径（./、../）原样返回，可以被反复调用。
 * @param filePath 本机路径，Windows 反斜杠或正斜杠都行
 * @returns 可以直接放进 src 的地址；空路径返回空字符串
 */
export function toFileUrl(filePath: unknown): string {
  if (typeof filePath !== 'string') return ''
  const raw = filePath.trim()
  if (!raw) return ''
  const slashed = raw.replace(/\\/g, '/')
  // 盘符 E:\ 或 E:/ 开头的是本机路径，不算带协议的地址
  if (SCHEME_PATTERN.test(slashed) && !DRIVE_PATTERN.test(slashed)) return raw
  if (slashed.startsWith('./') || slashed.startsWith('../')) return raw

  // 网络共享路径 //server/share/... 服务器名写在 file:// 后面
  if (slashed.startsWith('//')) {
    const segments = slashed.slice(2).split('/').filter(segment => segment !== '')
    return `file://${segments.map(encodeURIComponent).join('/')}`
  }

  const trimmed = slashed.replace(/^\/+/, '')
  const segments = trimmed.split('/').map((segment, index) => {
    // 第一段是盘符（E:）时保持原样，编码后反而认不出盘符
    if (index === 0 && DRIVE_PATTERN.test(`${segment}/`)) return segment
    return encodeURIComponent(segment)
  })
  return `file:///${segments.join('/')}`
}

/**
 * 把压缩包里的一个条目写成 archive:// 地址。
 * 压缩包路径本身也要按上面的规则编码，否则包放在带 # 的文件夹里时读不到。
 * @param archivePath 压缩包的本机路径
 * @param entryName 包内条目名，保留原始字符，这里负责编码
 * @returns archive:///包路径#编码后的条目名
 */
export function toArchiveUrl(archivePath: unknown, entryName: string): string {
  const fileUrl = toFileUrl(archivePath)
  if (!fileUrl) return ''
  // file:///E:/a.cbz -> /E:/a.cbz，拼到 archive:// 后面就是 archive:///E:/a.cbz
  const body = fileUrl.startsWith('file://') ? fileUrl.slice('file://'.length) : `/${fileUrl}`
  return `archive://${body}#${encodeURIComponent(entryName || '')}`
}