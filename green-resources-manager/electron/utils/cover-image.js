/**
 * 封面图片缩放。
 * 存档里的封面只是拿来显示，原样复制原图会让 Covers 目录涨到几个 GB。
 * 这里用 Electron 自带的 nativeImage 缩放，不额外依赖 sharp。
 */

const path = require('path')

/** 封面最长边的像素上限。超过这个尺寸才需要缩。 */
const COVER_MAX_EDGE = 720

/** 压缩后的 JPEG 质量 */
const JPEG_QUALITY = 85

/** nativeImage 转码会丢信息或丢帧，这些格式原样保留。 */
const PASSTHROUGH_EXTENSIONS = new Set(['.gif', '.webp', '.ico', '.svg', '.avif'])

/**
 * 懒加载 nativeImage。渲染进程的测试环境里 require('electron') 拿不到图像模块。
 * @returns {typeof import('electron').nativeImage | null}
 */
function getNativeImage() {
  try {
    const nativeImage = require('electron').nativeImage
    return nativeImage || null
  } catch {
    return null
  }
}

/**
 * 检查有没有透明像素。带透明的图只能存 PNG，压成 JPEG 会让透明区域变黑。
 * @param {Electron.NativeImage} image
 * @returns {boolean}
 */
function hasAlphaChannel(image) {
  let bitmap
  try {
    bitmap = image.toBitmap()
  } catch {
    // 读不出来时按有透明处理，宁可存 PNG 也不要黑底
    return true
  }
  for (let index = 3; index < bitmap.length; index += 4) {
    if (bitmap[index] !== 255) return true
  }
  return false
}

/**
 * 把一张图缩到最长边不超过 maxEdge。
 * 比原图还大时返回 null，调用方保留原文件，绝不把封面撑大。
 * @param {Buffer} buffer 原图数据
 * @param {{ maxEdge?: number, quality?: number, sourcePath?: string }} options
 *   sourcePath 只用来判断源格式，可以是虚构的名字
 * @returns {{ buffer: Buffer, ext: string } | null} 无法缩放时返回 null
 */
function shrinkCoverImage(buffer, options = {}) {
  const { maxEdge = COVER_MAX_EDGE, quality = JPEG_QUALITY, sourcePath = '' } = options
  if (!buffer || buffer.length === 0) return null

  const sourceExt = path.extname(sourcePath).toLowerCase()
  if (PASSTHROUGH_EXTENSIONS.has(sourceExt)) return null

  const nativeImage = getNativeImage()
  if (!nativeImage) return null

  const image = nativeImage.createFromBuffer(buffer)
  if (!image || image.isEmpty()) return null

  const { width, height } = image.getSize()
  const longest = Math.max(width, height)
  if (!longest) return null

  const scale = Math.min(1, maxEdge / longest)
  const resized = scale < 1
    ? image.resize({
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
        quality: 'best'
      })
    : image

  const keepAlpha = sourceExt === '.png' && hasAlphaChannel(resized)
  const output = keepAlpha ? resized.toPNG() : resized.toJPEG(quality)
  if (!output || output.length === 0 || output.length >= buffer.length) return null

  return { buffer: output, ext: keepAlpha ? '.png' : '.jpg' }
}

module.exports = {
  COVER_MAX_EDGE,
  JPEG_QUALITY,
  shrinkCoverImage
}
