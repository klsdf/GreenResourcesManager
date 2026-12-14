/**
 * 分卷压缩包。
 *
 * 一整套压缩包经常被拆成很多文件，例如 game.z001、game.z002、game.zip，
 * 或者 game.7z.001、game.part1.rar。中间那一卷自己不是完整压缩包，
 * 解压工具必须从带目录或第一卷的那个文件开始，才会把后面的卷一起读走。
 * 点任意一卷都先找到这一卷，避免用户必须记得该点哪一个。
 * 这里不用 Node 的 path，界面代码也会引用同一份判断。
 */

/**
 * 取出路径最后一段。斜杠和反斜杠都认。
 * @param {string} filePath 文件名或完整路径
 * @returns {string}
 */
function baseName(filePath) {
  const value = String(filePath || '')
  const slash = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
  return slash >= 0 ? value.slice(slash + 1) : value
}

/**
 * 去掉路径最后一段。没有分隔符时返回空字符串。
 * @param {string} filePath 完整路径
 * @returns {string}
 */
function dirName(filePath) {
  const value = String(filePath || '')
  const slash = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
  return slash >= 0 ? value.slice(0, slash) : ''
}

/**
 * 把文件名接到目录后面，沿用目录原来的斜杠。
 * @param {string} directory 目录
 * @param {string} name 文件名
 * @returns {string}
 */
function joinPath(directory, name) {
  if (!directory) return name
  const separator = directory.includes('\\') ? '\\' : '/'
  if (directory.endsWith('/') || directory.endsWith('\\')) return directory + name
  return directory + separator + name
}

/**
 * 普通压缩包的扩展名。长的放前面，避免 .tar.gz 被当成 .gz。
 * 分卷不在这里，分卷由 describeVolume 单独认。
 */
const ARCHIVE_EXTENSIONS = ['.tar.gz', '.tar.bz2', '.tar.xz', '.tgz', '.cbz', '.cbr', '.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz']

/**
 * 右键菜单要覆盖的分卷序号上限。
 * 注册表只能按完整扩展名登记，不能写「所有 .z 加数字」。
 * 常见分卷到几百卷就到头，再大的包点第一卷或最后的 .zip 仍然能解。
 */
const VOLUME_MENU_LIMITS = {
  /** 两位 zip 分卷，例如 .z01。 */
  zipShort: 99,
  /** 三位 zip 分卷，例如 .z001。 */
  zipLong: 999,
  /** 旧式 rar 续卷，例如 .r00。 */
  rarOld: 99,
  /** 纯数字分卷和 7z.001 这种最后一段，例如 .001。 */
  numeric: 300
}

/**
 * 看这个文件名是不是某一套分卷里的一卷。
 * 认不出就返回 null，调用方按普通文件处理。
 * @param {string} fileName 文件名，可以带路径
 * @returns {{ stem: string, entryName: string, kind: 'z' | 'dotted' | 'part-rar' | 'r' | 'numeric' } | null}
 */
function describeVolume(fileName) {
  const name = baseName(fileName)

  /** RAR 新式分卷：name.part1.rar、name.part01.rar。从 part1 解。 */
  let match = name.match(/^(.*)\.part(\d+)\.rar$/i)
  if (match) {
    const width = match[2].length
    return {
      stem: match[1],
      entryName: `${match[1]}.part${'1'.padStart(width, '0')}.rar`,
      kind: 'part-rar'
    }
  }

  /** 7-Zip 新式：name.7z.001、name.zip.001。从 .001 解。 */
  match = name.match(/^(.*)\.(7z|zip|rar)\.(\d{3})$/i)
  if (match) {
    return {
      stem: match[1],
      entryName: `${match[1]}.${match[2]}.001`,
      kind: 'dotted'
    }
  }

  /**
   * zip 分卷：name.z01、name.z001。
   * 目录通常在同名的 .zip 里，没有 .zip 时才从编号最小的那一卷开始。
   */
  match = name.match(/^(.*)\.z(\d{2,4})$/i)
  if (match) {
    const width = match[2].length
    return {
      stem: match[1],
      entryName: `${match[1]}.z${'1'.padStart(width, '0')}`,
      kind: 'z'
    }
  }

  /** 旧式 RAR：name.r00、name.r01。真正的第一卷通常是 name.rar。 */
  match = name.match(/^(.*)\.r(\d{2})$/i)
  if (match) {
    return {
      stem: match[1],
      entryName: `${match[1]}.rar`,
      kind: 'r'
    }
  }

  /**
   * 纯数字分卷：name.001、name.002。
   * 只认三位，避免把 notes.2024 这种年份文件名当成压缩包。
   */
  match = name.match(/^(.*)\.(\d{3})$/i)
  if (match) {
    return {
      stem: match[1],
      entryName: `${match[1]}.001`,
      kind: 'numeric'
    }
  }

  return null
}

/**
 * 这个名字是不是可以解压的压缩包，包括分卷里的任意一卷。
 * @param {string} fileName 文件名或完整路径
 * @returns {boolean}
 */
function isArchiveName(fileName) {
  const lower = baseName(fileName).toLowerCase()
  if (!lower) return false
  if (ARCHIVE_EXTENSIONS.some((extension) => lower.endsWith(extension))) return true
  return describeVolume(lower) != null
}

/**
 * 解压后文件夹用的名字。
 * 分卷去掉 .z001、.7z.001、.part01.rar，普通压缩包去掉 .zip、.tar.gz。
 * 同一套分卷无论点哪一卷，都得到同一个名字。
 * @param {string} fileName 文件名或完整路径
 * @returns {string}
 */
function archiveDisplayName(fileName) {
  const name = baseName(fileName)
  const volume = describeVolume(name)
  if (volume) return volume.stem
  const lower = name.toLowerCase()
  for (const extension of ARCHIVE_EXTENSIONS) {
    if (lower.endsWith(extension)) return name.slice(0, name.length - extension.length)
  }
  return name
}

/**
 * 同一套分卷的比较键。多选 z001、z002、zip 时只解一次。
 * @param {string} filePath 完整路径
 * @returns {string}
 */
function archiveGroupKey(filePath) {
  const directory = dirName(filePath).replace(/\\/g, '/').toLowerCase()
  const stem = archiveDisplayName(filePath).toLowerCase()
  return `${directory}|${stem}`
}

/**
 * 找到应该交给 7-Zip 或 WinRAR 的那一个文件。
 * zip 分卷优先同名 .zip，因为中央目录在最后一卷；其余从第一卷开始。
 * 开头那卷不在旁边时，退回用户点的文件，让解压工具自己报缺卷。
 * @param {string} archivePath 用户点中的文件
 * @param {(candidate: string) => boolean} exists 文件是否存在
 * @returns {string}
 */
function resolveExtractPath(archivePath, exists) {
  const filePath = String(archivePath || '')
  const volume = describeVolume(filePath)
  if (!volume || typeof exists !== 'function') return filePath

  const directory = dirName(filePath)
  if (volume.kind === 'z') {
    const zipPath = joinPath(directory, `${volume.stem}.zip`)
    if (exists(zipPath)) return zipPath
  }
  if (volume.kind === 'r') {
    const rarPath = joinPath(directory, `${volume.stem}.rar`)
    if (exists(rarPath)) return rarPath
    const firstOld = joinPath(directory, `${volume.stem}.r00`)
    if (exists(firstOld)) return firstOld
    return filePath
  }

  const entryPath = joinPath(directory, volume.entryName)
  if (exists(entryPath)) return entryPath
  return filePath
}

/**
 * 7z.001、zip.001 这种分卷中间的格式名。
 * game.7z.001 和 game.zip.001 的主名都是 game，要靠这一段分开。
 * @param {string} fileName 文件名
 * @returns {string}
 */
function dottedMiddle(fileName) {
  const match = baseName(fileName).match(/^(.*)\.(7z|zip|rar)\.(\d{3})$/i)
  return match ? match[2].toLowerCase() : ''
}

/**
 * 两个文件是不是同一套压缩包。
 * 用来在删除时把分卷一起算上，同时避开旁边另一个碰巧同名的压缩包。
 * zip 分卷的目录在 .zip 上，所以 .z001 和同名 .zip 算一套。
 * .7z.001 不连带单独的 .7z，那是另一个文件。
 * @param {string} anchorName 用户解压的那个文件
 * @param {string} otherName 同一文件夹里的另一个文件
 * @returns {boolean}
 */
function isSameArchiveSet(anchorName, otherName) {
  const anchor = baseName(anchorName)
  const other = baseName(otherName)
  if (!anchor || !other) return false
  if (anchor.toLowerCase() === other.toLowerCase()) return true

  /** 用户点中的那一卷。普通 zip、rar 这里是 null。 */
  const anchorVolume = describeVolume(anchor)
  /** 旁边那个文件。不是分卷就是 null。 */
  const otherVolume = describeVolume(other)
  const anchorStem = (anchorVolume ? anchorVolume.stem : archiveDisplayName(anchor)).toLowerCase()
  const otherLower = other.toLowerCase()

  if (anchorVolume) {
    if (otherVolume) {
      if (otherVolume.kind !== anchorVolume.kind) return false
      if (otherVolume.stem.toLowerCase() !== anchorVolume.stem.toLowerCase()) return false
      if (anchorVolume.kind === 'dotted') return dottedMiddle(anchor) === dottedMiddle(other)
      return true
    }
    if (anchorVolume.kind === 'z') return otherLower === `${anchorStem}.zip`
    if (anchorVolume.kind === 'r') return otherLower === `${anchorStem}.rar`
    return false
  }

  if (!otherVolume || otherVolume.stem.toLowerCase() !== anchorStem) return false
  if (anchor.toLowerCase().endsWith('.zip')) {
    if (otherVolume.kind === 'z') return true
    return otherVolume.kind === 'dotted' && dottedMiddle(other) === 'zip'
  }
  if (anchor.toLowerCase().endsWith('.rar') && otherVolume.kind === 'r') return true
  return false
}

/**
 * 从同目录的文件名里挑出这一套压缩包，包含全部分卷。
 * 只返回名单里真实有的文件，不凭空补不存在的卷。
 * @param {string} anchorName 用户解压的那个文件
 * @param {string[]} siblingNames 同一文件夹里的文件名
 * @returns {string[]}
 */
function listArchivePartNames(anchorName, siblingNames) {
  /** 已经收进结果的小写文件名，避免大小写不同时删两次。 */
  const seen = new Set()
  /** 要删的文件名，用目录里的原始大小写。 */
  const matched = []
  for (const name of Array.isArray(siblingNames) ? siblingNames : []) {
    const base = baseName(name)
    if (!base || !isSameArchiveSet(anchorName, base)) continue
    const key = base.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    matched.push(base)
  }
  return matched
}

/**
 * 按序号生成扩展名。Windows 右键只能按完整扩展名登记。
 * @param {string[]} list 结果写到这里
 * @param {string} prefix 点号和固定字母，例如 .z
 * @param {number} from 起始序号，包含
 * @param {number} to 结束序号，包含
 * @param {number} width 位数，不足补 0
 */
function pushNumberedExtensions(list, prefix, from, to, width) {
  for (let index = from; index <= to; index += 1) {
    list.push(`${prefix}${String(index).padStart(width, '0')}`)
  }
}

/**
 * 右键菜单要额外登记的分卷扩展名。
 * .rar、.zip、.7z 本来就有菜单，这里只补中间卷和第一卷的扩展名。
 * @returns {string[]}
 */
function volumeMenuExtensions() {
  /** 去重后的扩展名。 .z01 和 .001 不会撞。 */
  const extensions = []
  pushNumberedExtensions(extensions, '.z', 1, VOLUME_MENU_LIMITS.zipShort, 2)
  pushNumberedExtensions(extensions, '.z', 1, VOLUME_MENU_LIMITS.zipLong, 3)
  pushNumberedExtensions(extensions, '.r', 0, VOLUME_MENU_LIMITS.rarOld, 2)
  pushNumberedExtensions(extensions, '.', 1, VOLUME_MENU_LIMITS.numeric, 3)
  return extensions
}

// 必须用 module.exports。界面那边的具名导入由 vite.config.js 的 archiveVolumesEsm 补上。
module.exports = {
  ARCHIVE_EXTENSIONS,
  describeVolume,
  isArchiveName,
  archiveDisplayName,
  archiveGroupKey,
  resolveExtractPath,
  isSameArchiveSet,
  listArchivePartNames,
  volumeMenuExtensions
}
