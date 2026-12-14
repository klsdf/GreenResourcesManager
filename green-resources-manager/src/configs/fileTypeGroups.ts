/**
 * 批量导入里扩展名的总类。
 * 每一类有一个总开关：勾上就选中这一类里当前页面能搜的全部扩展名，取消就全部去掉。
 * 页面没有的扩展名不出现，所以游戏页只会看到可执行文件、脚本和压缩包。
 */

/** 一类扩展名。 */
export interface FileTypeGroup {
  /** 稳定标识，用来做列表的 key。 */
  id: string
  /** 总开关上的名字。 */
  label: string
  /** 这一类包含的扩展名，带点，小写。 */
  extensions: string[]
}

/**
 * 固定的分类顺序。
 * 可执行文件是 exe、msi。脚本是 bat、快捷方式和 Flash 这类双击就能开、但不是主程序的文件。压缩包单独一类。
 * 图片、视频、音频、文档只在对应页面有这些扩展名时出现。
 */
const FILE_TYPE_GROUPS: FileTypeGroup[] = [
  { id: 'executable', label: '可执行文件', extensions: ['.exe', '.msi'] },
  { id: 'script', label: '脚本', extensions: ['.bat', '.cmd', '.swf', '.lnk'] },
  {
    id: 'archive',
    label: '压缩包',
    extensions: ['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.tar.gz', '.tar.bz2', '.tar.xz', '.cbz', '.cbr']
  },
  {
    id: 'image',
    label: '图片',
    extensions: ['.jpg', '.jpeg', '.jpe', '.jfif', '.png', '.gif', '.bmp', '.webp', '.avif', '.svg', '.ico', '.tiff', '.tif', '.heic', '.heif']
  },
  {
    id: 'video',
    label: '视频',
    extensions: ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v', '.mpg', '.mpeg', '.3gp', '.ogv', '.ts', '.m2ts']
  },
  {
    id: 'audio',
    label: '音频',
    extensions: ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma', '.opus', '.ape', '.alac', '.aiff']
  },
  {
    id: 'document',
    label: '文档',
    extensions: ['.txt', '.epub', '.pdf', '.mobi', '.azw', '.azw3', '.doc', '.docx', '.rtf', '.md']
  }
]

/**
 * 把当前页面能搜的扩展名按总类分组。
 * 没出现在已知分类里的扩展名收进「其他」，避免页面新增类型后勾选框消失。
 * @param available 当前页面的扩展名，保留原来的写法
 */
export function groupAvailableExtensions(available: string[]): FileTypeGroup[] {
  /** 还没归类的扩展名，用小写比较。 */
  const remaining = new Set(available.map(ext => ext.toLowerCase()))
  /** 小写扩展名对应页面里原来的写法。 */
  const originalByLower = new Map(available.map(ext => [ext.toLowerCase(), ext]))
  /** 这一页实际要显示的分类。 */
  const groups: FileTypeGroup[] = []

  for (const definition of FILE_TYPE_GROUPS) {
    const matched = definition.extensions
      .map(ext => ext.toLowerCase())
      .filter(ext => remaining.has(ext))
      .map(ext => originalByLower.get(ext) || ext)
    if (matched.length === 0) continue
    matched.forEach(ext => remaining.delete(ext.toLowerCase()))
    groups.push({ id: definition.id, label: definition.label, extensions: matched })
  }

  const leftover = available.filter(ext => remaining.has(ext.toLowerCase()))
  if (leftover.length > 0) {
    groups.push({ id: 'other', label: '其他', extensions: leftover })
  }
  return groups
}
