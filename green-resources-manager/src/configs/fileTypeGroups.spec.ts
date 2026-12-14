import { describe, expect, it } from 'vitest'
import { groupAvailableExtensions } from './fileTypeGroups'

describe('批量导入文件类型分组', () => {
  it('游戏页分成可执行文件、脚本和压缩包', () => {
    const groups = groupAvailableExtensions([
      '.exe', '.swf', '.bat', '.lnk', '.msi',
      '.zip', '.rar', '.7z', '.tar', '.gz', '.tar.gz', '.bz2', '.tar.bz2', '.xz', '.tar.xz', '.cbz', '.cbr'
    ])
    expect(groups.map(group => group.label)).toEqual(['可执行文件', '脚本', '压缩包'])
    expect(groups[0].extensions).toEqual(['.exe', '.msi'])
    expect(groups[1].extensions).toEqual(['.bat', '.swf', '.lnk'])
    expect(groups[2].extensions).toContain('.zip')
    expect(groups[2].extensions).toContain('.tar.gz')
  })

  it('没有的分类不显示，认不出的扩展名放进其他', () => {
    const groups = groupAvailableExtensions(['.png', '.jpg', '.xyz'])
    expect(groups.map(group => group.id)).toEqual(['image', 'other'])
    expect(groups[1].extensions).toEqual(['.xyz'])
  })
})
