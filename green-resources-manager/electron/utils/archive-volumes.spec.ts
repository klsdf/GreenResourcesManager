import { describe, expect, it } from 'vitest'
import {
  archiveDisplayName,
  archiveGroupKey,
  isArchiveName,
  listArchivePartNames,
  resolveExtractPath,
  volumeMenuExtensions
} from './archive-volumes.js'

/**
 * 测试用的存在判断。路径分隔符和大小写都忽略，和 Windows 一样。
 * @param files 认为存在的路径
 */
function existsIn(files: string[]) {
  const known = new Set(files.map(file => file.replace(/\\/g, '/').toLowerCase()))
  return (candidate: string) => known.has(candidate.replace(/\\/g, '/').toLowerCase())
}

describe('分卷压缩包', () => {
  it('把 z001、7z.001、part 和旧式 rar 都认成压缩包', () => {
    expect(isArchiveName('D:/pack/game.z001')).toBe(true)
    expect(isArchiveName('game.z02')).toBe(true)
    expect(isArchiveName('game.7z.003')).toBe(true)
    expect(isArchiveName('game.part02.rar')).toBe(true)
    expect(isArchiveName('game.r01')).toBe(true)
    expect(isArchiveName('game.002')).toBe(true)
    expect(isArchiveName('game.zip')).toBe(true)
    expect(isArchiveName('game.exe')).toBe(false)
    expect(isArchiveName('notes.2024')).toBe(false)
  })

  it('zip 分卷从旁边的 zip 开始，没有 zip 时从 z001 开始', () => {
    const withZip = existsIn(['D:/pack/game.zip', 'D:/pack/game.z001', 'D:/pack/game.z002'])
    expect(resolveExtractPath('D:/pack/game.z002', withZip)).toBe('D:/pack/game.zip')

    const onlyVolumes = existsIn(['D:/pack/game.z001', 'D:/pack/game.z003'])
    expect(resolveExtractPath('D:/pack/game.z003', onlyVolumes)).toBe('D:/pack/game.z001')
  })

  it('7z、rar 分卷都回到第一卷，解压文件夹用同一套名字', () => {
    const files = existsIn([
      'D:/pack/show.7z.001',
      'D:/pack/show.part01.rar',
      'D:/pack/old.rar',
      'D:/pack/movie.001'
    ])
    expect(resolveExtractPath('D:/pack/show.7z.004', files)).toBe('D:/pack/show.7z.001')
    expect(resolveExtractPath('D:/pack/show.part03.rar', files)).toBe('D:/pack/show.part01.rar')
    expect(resolveExtractPath('D:/pack/old.r02', files)).toBe('D:/pack/old.rar')
    expect(resolveExtractPath('D:/pack/movie.003', files)).toBe('D:/pack/movie.001')
    expect(archiveDisplayName('game.z003')).toBe('game')
    expect(archiveDisplayName('show.7z.001')).toBe('show')
    expect(archiveDisplayName('game.tar.gz')).toBe('game')
    expect(archiveGroupKey('D:/pack/game.z002')).toBe(archiveGroupKey('D:/pack/game.zip'))
  })

  it('删除时带走同一套分卷，不碰旁边别的压缩包', () => {
    const names = ['game.zip', 'game.z001', 'game.z002', 'game.7z', 'readme.txt', 'other.z001']
    expect(listArchivePartNames('game.z002', names)).toEqual(['game.zip', 'game.z001', 'game.z002'])
    expect(listArchivePartNames('game.zip', names)).toEqual(['game.zip', 'game.z001', 'game.z002'])
    expect(listArchivePartNames('D:/pack/show.7z.003', ['show.7z.001', 'show.7z.003', 'show.7z'])).toEqual([
      'show.7z.001',
      'show.7z.003'
    ])
    expect(listArchivePartNames('old.r01', ['old.rar', 'old.r00', 'old.r01', 'old.part1.rar'])).toEqual([
      'old.rar',
      'old.r00',
      'old.r01'
    ])
    expect(listArchivePartNames('show.part02.rar', ['show.part01.rar', 'show.part02.rar', 'show.rar'])).toEqual([
      'show.part01.rar',
      'show.part02.rar'
    ])
    expect(listArchivePartNames('movie.002', ['movie.001', 'movie.002', 'movie.zip'])).toEqual([
      'movie.001',
      'movie.002'
    ])
  })

  it('右键扩展名覆盖 z001 和 001', () => {
    const extensions = volumeMenuExtensions()
    expect(extensions).toContain('.z001')
    expect(extensions).toContain('.z01')
    expect(extensions).toContain('.001')
    expect(extensions).toContain('.r00')
    expect(extensions).not.toContain('.zip')
  })
})
