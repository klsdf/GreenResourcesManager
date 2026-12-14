/// <reference types="vitest" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

/**
 * 界面和主进程共用 electron/utils/archive-volumes.js。
 * 主进程用 require，文件里只能写 module.exports，不能写 export，否则 Electron 直接语法错误。
 * Vite 把项目里的 js 当成 ES 模块，认不出 module.exports，页面一进来就报 isArchiveName 不存在。
 * 这里只改交给浏览器的那一份：把导出对象换成普通变量，再补上具名导出。磁盘上的文件仍给 Electron 用。
 * @returns {import('vite').Plugin}
 */
function archiveVolumesEsm() {
  return {
    name: 'archive-volumes-esm',
    transform(code, id) {
      const filePath = id.split('?')[0].replace(/\\/g, '/')
      if (!filePath.endsWith('/electron/utils/archive-volumes.js')) return null
      const rewritten = code.replace('module.exports = {', 'const archiveVolumeExports = {')
      if (rewritten === code) return null
      return {
        code: `${rewritten}
export {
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
export default archiveVolumeExports
`,
        map: null
      }
    }
  }
}

export default defineConfig({
  plugins: [vue(), archiveVolumesEsm()],
  resolve: {
    alias: {
      '@resources': resolve(__dirname, 'src/configs/resources')
    }
  },
  base: './',
  css: {
    preprocessorOptions: {
      scss: {
        // 改用 Sass 的编译器接口。旧的 render 接口会在 Dart Sass 2.0 移除，这就是终端里的 legacy-js-api 警告。
        api: 'modern-compiler'
      }
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pet: resolve(__dirname, 'pet.html'),
        'comic-viewer': resolve(__dirname, 'comic-viewer.html'),
        'novel-viewer': resolve(__dirname, 'novel-viewer.html'),
        'video-player': resolve(__dirname, 'video-player.html'),
        'audio-player': resolve(__dirname, 'audio-player.html')
      },
      output: {
        manualChunks: {
          'vue-vendor': ['vue', 'vue-router', 'pinia'],
          'pdf-vendor': ['pdfjs-dist'],
          'epub-vendor': ['epubjs'],
          'prism-vendor': ['prismjs', 'prism-themes'],
          'ui-vendor': ['vue-json-pretty']
        }
      }
    }
  },
  publicDir: 'public',
  server: {
    port: 5173,
    host: '0.0.0.0',
    strictPort: false,
    open: false
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: [
      'src/**/*.{test,spec}.{js,ts,vue}',
      'electron/**/*.{test,spec}.{js,ts}'
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{js,ts,vue}', 'electron/**/*.js'],
      exclude: [
        'src/third-party/**',
        'src/assets/**',
        'src/**/*.spec.{js,ts}',
        'electron/**/*.spec.js',
        'src/global.d.ts'
      ]
    }
  }
})
