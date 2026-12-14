/** 分卷压缩包属于哪一种命名。 */
export type ArchiveVolumeKind = 'z' | 'dotted' | 'part-rar' | 'r' | 'numeric'

/** 从文件名里认出的一套分卷。 */
export interface ArchiveVolumeDescription {
  /** 去掉分卷后缀后的名字，用来建解压文件夹。 */
  stem: string
  /** 应该交给解压工具的那一卷的文件名。 */
  entryName: string
  /** 命名方式。 */
  kind: ArchiveVolumeKind
}

/**
 * 看这个文件名是不是某一套分卷里的一卷。
 * @param fileName 文件名或完整路径
 */
export function describeVolume(fileName: string): ArchiveVolumeDescription | null

/**
 * 这个名字是不是可以解压的压缩包，包括分卷里的任意一卷。
 * @param fileName 文件名或完整路径
 */
export function isArchiveName(fileName: string): boolean

/**
 * 解压后文件夹用的名字。同一套分卷得到同一个名字。
 * @param fileName 文件名或完整路径
 */
export function archiveDisplayName(fileName: string): string

/**
 * 同一套分卷的比较键。
 * @param filePath 完整路径
 */
export function archiveGroupKey(filePath: string): string

/**
 * 找到应该交给解压工具的那一个文件。
 * @param archivePath 用户点中的文件
 * @param exists 文件是否存在
 */
export function resolveExtractPath(archivePath: string, exists: (candidate: string) => boolean): string

/**
 * 两个文件是不是同一套压缩包。
 * @param anchorName 用户解压的那个文件
 * @param otherName 同一文件夹里的另一个文件
 */
export function isSameArchiveSet(anchorName: string, otherName: string): boolean

/**
 * 从同目录的文件名里挑出这一套压缩包，包含全部分卷。
 * @param anchorName 用户解压的那个文件
 * @param siblingNames 同一文件夹里的文件名
 */
export function listArchivePartNames(anchorName: string, siblingNames: string[]): string[]

/** 右键菜单要额外登记的分卷扩展名。 */
export function volumeMenuExtensions(): string[]
