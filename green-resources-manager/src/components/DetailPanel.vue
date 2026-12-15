<template>
  <div v-if="visible" class="detail-overlay" @mousedown="handleOverlayMouseDown">
    <div class="detail-content" @mousedown.stop>
      <div class="detail-header">
        <button 
          class="detail-favorite" 
          :class="{ 'favorited': item?.isFavorite?.value ?? item?.isFavorite }"
          @click="handleFavoriteClick"
          :title="(item?.isFavorite?.value ?? item?.isFavorite) ? '取消收藏' : '收藏'"
        >
          {{ (item?.isFavorite?.value ?? item?.isFavorite) ? '⭐' : '☆' }}
        </button>
        <!-- 标题跟在收藏星右侧，关闭按钮单独靠右，避免长标题把关闭挤出顶栏。 -->
        <h2 v-if="item" class="detail-title">
          <span class="detail-title__name">{{ computedTitle }}</span>
          <span class="resource-type-badge">{{ resourceTypeLabel }}</span>
        </h2>
        <button class="detail-close" @click="close">✕</button>
      </div>
      <div class="detail-body" v-if="item">
        <!-- 左列只放封面和评价。标题已经在顶栏，这里不再重复。 -->
        <div class="detail-left">
          <div class="detail-image">
            <img 
              :key="detailCoverKey"
              :src="detailCoverSrc" 
              :alt="item.name?.value ?? item.name"
              @error="handleImageError"
            >
            <!-- 文件不存在错误图标 -->
            <div v-if="showFileError" class="file-error-icon" :title="$lt('本地文件不存在')">
              ⚠️
            </div>
          </div>
          <button
            v-if="canUseAppIconAsCover"
            type="button"
            class="btn-app-icon-cover"
            :disabled="appIconCoverLoading"
            :title="$lt('读取这个程序自带的图标，设为封面')"
            @click="useAppIconAsCover"
          >
            {{ $lt(appIconCoverLoading ? '正在读取图标' : '使用应用图标作为封面') }}
          </button>
          <div class="detail-rating">
            <h4 class="rating-title">{{ $lt('玩家评价') }}</h4>
            <fun-rate
              :model-value="getFieldValue(item.rating) || 0"
              :comment="getFieldValue(item.comment) || getFieldValue(item.notes) || ''"
              show-comment
              @update:model-value="handleRatingChange"
              @update:comment="handleCommentChange"
            />
            <button
              type="button"
              class="completion-mark"
              :class="{ 'completion-mark--done': isFinished, 'completion-mark--pop': completionPopping }"
              :title="isFinished ? $lt('再点一次可以取消') : $lt(completionPhrase)"
              @click="handleFinishedToggle"
            >
              <span class="completion-mark__seal">{{ isFinished ? '✓' : '✦' }}</span>
              <span>{{ $lt(isFinished ? completionDonePhrase : completionPhrase) }}</span>
            </button>
            <p v-if="isFinished && finishedAtText" class="completion-mark__time">{{ finishedAtText }}</p>
          </div>
        </div>
        <div class="detail-info">
          <!-- 客观信息：资源本身的属性。页面上有的字段都列出，没填的也占一行。 -->
          <section v-if="objectiveLines.length" class="detail-block">
            <h4 class="detail-block__title">{{ $lt('客观信息') }}</h4>
            <dl class="detail-facts">
              <template v-for="line in objectiveLines" :key="line.key">
                <dt>{{ $lt(line.label) }}</dt>
                <dd :class="{ 'is-empty': line.empty }" :title="line.empty ? '' : line.value">
                  {{ line.empty ? $lt('未填写') : line.value }}
                </dd>
              </template>
            </dl>
          </section>

          <!-- 描述信息 -->
          <div class="detail-description" v-if="item.description?.value ?? item.description">
            <h4 class="description-title">{{ descriptionTitle }}</h4>
            <p class="description-content">{{ item.description?.value ?? item.description }}</p>
          </div>

          <!-- 标签信息 -->
          <div class="detail-tags" v-if="(item.tags?.value ?? item.tags) && (item.tags?.value ?? item.tags).length > 0">
            <h4 class="tags-title">{{ tagsTitle }}</h4>
            <div class="tags-container">
              <fun-tag 
                v-for="tag in (item.tags?.value ?? item.tags)" 
                :key="tag" 
                :text="tag"
              />
            </div>
          </div>
          
          <!-- 浏览数据：时长、次数和时间，是打开之后才产生的记录。 -->
          <section v-if="computedStats.length" class="detail-block">
            <h4 class="detail-block__title">{{ $lt('浏览数据') }}</h4>
            <div class="detail-stats">
              <div 
                v-for="stat in computedStats" 
                :key="stat.label" 
                class="stat-item"
              >
                <span class="stat-label">{{ $lt(stat.label) }}</span>
                <span class="stat-value">{{ stat.value }}</span>
              </div>
            </div>
          </section>
        </div>

        <!-- 操作按钮横跨两列，六个按钮同一行。 -->
        <div class="detail-actions">
          <button 
            v-for="action in computedActions" 
            :key="action.key"
            :class="action.class"
            @click="(e) => {
              console.log('📋 [DetailPanel] 按钮被点击:', {
                actionKey: action.key,
                actionLabel: action.label,
                event: e,
                target: e.target,
                currentTarget: e.currentTarget,
                timestamp: new Date().toISOString()
              })
              handleAction(action.key)
            }"
          >
            <span class="btn-icon">{{ action.icon }}</span>
            {{ $lt(action.label) }}
          </button>
        </div>
      </div>
      
      <!-- 额外的内容区域（如图片分页等） -->
      <div v-if="$slots.extra" class="extra-section">
        <slot name="extra"></slot>
      </div>
    </div>
  </div>
</template>

<script>
import coverManager from '../utils/CoverManager.ts'
import notify from '../utils/NotificationService.ts'
import { playCompletionCelebration } from '../utils/completionCelebration.ts'
import { websiteStatusText } from '../utils/websiteCapture.ts'
import { isArchiveName } from '../../electron/utils/archive-volumes.js'

export default {
  name: 'DetailPanel',
  props: {
    visible: {
      type: Boolean,
      default: false
    },
    item: {
      type: Object,
      default: null
    },
    /** 当前页的字段定义。详情只补上原布局没显示的那些 */
    pageFieldDefs: {
      type: Array,
      default: () => []
    },
    type: {
      type: String,
      required: true,
      validator: value => ['game', 'software', 'image', 'album', 'video', 'audio', 'novel', 'website', 'file', 'folder'].includes(value)
    },
    isRunning: {
      type: Boolean,
      default: false
    },
    stats: {
      type: Array,
      default: () => []
    },
    actions: {
      type: Array,
      default: () => []
    },
    // 统一的更新函数（如果提供，组件内部会自动处理评分、评论和收藏）
    onUpdateResource: {
      type: Function,
      default: null
    }
  },
  emits: ['close', 'action', 'update-rating', 'update-comment', 'toggle-favorite', 'update-finished'],
  data() {
    return {
      /** 详情页左侧正在显示的封面。先放默认图，等相对路径解析完再换成真正的封面。 */
      detailCoverSrc: './default-image.png',
      /**
       * 封面地址每换一次就加一。
       * 用来丢掉上一张图留下的加载失败事件，避免它把已经读出来的封面又改回默认图。
       */
      detailCoverKey: 0,
      /** 这次解析对应的原始封面路径。慢请求回来时用来判断封面有没有已经换成另一张。 */
      detailCoverRequestPath: '',
      /** 完成按钮正在弹一下。只在刚点亮时为真，用来配合烟花。 */
      completionPopping: false,
      /** 正在把程序图标写成封面。避免连点重复提取。 */
      appIconCoverLoading: false
    }
  },
  watch: {
    coverSourcePath: {
      immediate: true,
      handler(path) {
        this.loadDetailCover(path)
      }
    }
  },
  computed: {
    /**
     * 这条资源是否已经标记完成。
     */
    isFinished() {
      return this.getFieldValue(this.item?.finished) === true
    },
    /**
     * 未完成时按钮上的句子，例如「标记为已看完」。
     */
    completionPhrase() {
      return this.completionCopy().idle
    },
    /**
     * 完成后按钮上的句子，例如「已看完」。
     */
    completionDonePhrase() {
      return this.completionCopy().done
    },
    /**
     * 完成日期。只显示日期，时间留在存档里。
     */
    finishedAtText() {
      const raw = this.getFieldValue(this.item?.finishedAt)
      if (!raw || typeof raw !== 'string') return ''
      const date = new Date(raw)
      if (Number.isNaN(date.getTime())) return ''
      return date.toLocaleDateString()
    },
    descriptionTitle() {
      // 从配置中读取，如果没有配置返回默认值
      const config = this.detailPanelConfig
      return config?.descriptionTitle || '简介'
    },
    tagsTitle() {
      // 从配置中读取，如果没有配置返回默认值
      const config = this.detailPanelConfig
      return config?.tagsTitle || '标签'
    },
    /**
     * 游戏或软件对应的程序文件。
     * 图标从这里提取。没有路径时不能提供这个封面选项。
     */
    appExecutablePath() {
      const value = this.getFieldValue(this.item?.resourcePath)
      return typeof value === 'string' ? value.trim() : ''
    },
    /**
     * 只有游戏和软件，并且文件是 exe 或快捷方式时，才显示「使用应用图标作为封面」。
     * 漫画、电影没有程序图标，不出现这个按钮。
     */
    canUseAppIconAsCover() {
      const kind = String(this.getFieldValue(this.item?.resourceType) || this.item?.constructor?.name || '').toLowerCase()
      if (kind !== 'game' && kind !== 'software') return false
      return /\.(exe|lnk)$/i.test(this.appExecutablePath)
    },
    /**
     * 详情页左侧封面的原始路径。
     * 电影的自动封面写在 thumbnail 里，路径是 Video/Covers 这种相对路径，不能直接当图片地址。
     * 电影优先看 thumbnail，避免别的空字段或旧字段抢在前面。
     */
    coverSourcePath() {
      if (!this.item) return ''
      const kind = String(this.getFieldValue(this.item.resourceType) || this.item.constructor?.name || '').toLowerCase()
      const preferThumbnail = kind === 'movie' || kind === 'video' || kind === 'videofolder' || kind === 'anime'
      const fields = preferThumbnail
        ? ['thumbnail', 'thumbnailPath', 'coverPath', 'cover', 'image', 'favicon']
        : ['coverPath', 'image', 'cover', 'thumbnail', 'thumbnailPath', 'favicon']
      for (const field of fields) {
        const value = this.getFieldValue(this.item[field])
        if (typeof value === 'string' && value.trim() !== '') return value.trim()
      }
      return ''
    },
    // 获取资源的详情页配置
    detailPanelConfig() {
      if (!this.item) return null
      // 从资源的构造函数获取配置
      const ResourceClass = this.item.constructor
      return ResourceClass?.detailPanelConfig || null
    },
    // 根据配置生成主标题
    computedTitle() {
      if (!this.item) return ''
      const config = this.detailPanelConfig
      if (config?.title) {
        const fieldValue = this.getFieldValueFromItem(this.item, config.title.field)
        if (config.title.formatter) {
          return this.applyFormatter(fieldValue, config.title.formatter)
        }
        return fieldValue || ''
      }
      // 如果没有配置，使用默认的 name 字段
      return this.item.name?.value ?? this.item.name ?? ''
    },
    /**
     * 客观信息行。
     * 按页面字段的顺序把引擎、路径、发行商这些属性都列出来。
     * 名字、简介、标签和封面另有位置。游玩时长这类记录不放在这里。
     */
    objectiveLines() {
      if (!this.item) return []
      const config = this.detailPanelConfig
      /** 打开之后才产生的字段，留给浏览数据。总页数这类资源属性不在这里。 */
      const subjective = new Set(
        (config?.dataRecords || []).map(record => record?.field).filter(Boolean)
      )
      /** 已经在标题、简介、标签或封面上显示过的字段。 */
      const hidden = new Set([
        'name', 'description', 'tags', 'coverPath', 'cover', 'thumbnail', 'thumbnailPath',
        'rating', 'comment', 'notes', 'id', 'resourceType', 'fingerprint'
      ])
      const infoByField = new Map()
      for (const info of config?.objectiveInfo || []) {
        if (info?.field) infoByField.set(info.field, info)
      }
      const ordered = []
      const seen = new Set()
      /**
       * 按出现顺序收进一行。封面和已经归到别处的字段跳过。
       * @param {string} key 字段名
       * @param {string} label 显示名
       * @param {string} editor 编辑器类型
       */
      const pushKey = (key, label, editor) => {
        if (!key || seen.has(key) || hidden.has(key) || subjective.has(key)) return
        if (editor === 'cover') return
        seen.add(key)
        ordered.push({ key, label, editor, info: infoByField.get(key) })
      }
      const defs = Array.isArray(this.pageFieldDefs) ? this.pageFieldDefs : []
      for (const def of defs) pushKey(def?.key, def?.label, def?.editor)
      for (const info of config?.objectiveInfo || []) pushKey(info.field, info.label, '')
      return ordered.map(entry => this.formatObjectiveLine(entry))
    },
    /**
     * 这一页配置了、但详情原有版式没有画出的字段。
     * 名字、简介、标签和原来的客观信息不再重复。文件和封面已经在左侧，也不再写一遍路径。
     */
    pageOnlyFields() {
      const defs = Array.isArray(this.pageFieldDefs) ? this.pageFieldDefs : []
      if (!this.item || defs.length === 0) return []
      const shown = new Set(['name', 'description', 'tags', 'coverPath', 'cover', 'thumbnail', 'thumbnailPath', 'resourcePath', 'rating', 'comment', 'notes', 'id', 'resourceType'])
      const config = this.detailPanelConfig
      if (config?.title?.field) shown.add(config.title.field)
      for (const info of config?.objectiveInfo || []) {
        if (info?.field) shown.add(info.field)
        for (const fallback of info?.fallbackFields || []) shown.add(fallback)
      }
      for (const record of config?.dataRecords || []) {
        if (record?.field) shown.add(record.field)
      }
      const lines = []
      for (const def of defs) {
        if (!def?.key || shown.has(def.key)) continue
        if (def.editor === 'file' || def.editor === 'folder' || def.editor === 'cover') continue
        let value = this.getFieldValueFromItem(this.item, def.key)
        if ((value === undefined || value === null) && this.item.retainedFields) {
          value = this.item.retainedFields[def.key]
        }
        if (Array.isArray(value)) value = value.filter(item => item != null && String(item).trim() !== '').join('、')
        if (value === undefined || value === null || value === '' || value === false) continue
        lines.push({ key: def.key, label: def.label || def.key, value: String(value) })
      }
      return lines
    },
    // 资源类型标签
    resourceTypeLabel() {
      // 优先从 item.resourceType 获取，直接返回原始类型
      return this.item?.resourceType?.value ?? this.item?.resourceType ?? this.type
    },
    // 根据配置生成客观信息区
    computedObjectiveInfo() {
      if (!this.item) return []
      const config = this.detailPanelConfig
      if (!config?.objectiveInfo || !Array.isArray(config.objectiveInfo)) {
        return []
      }
      
      return config.objectiveInfo.map(infoConfig => {
        let fieldValue = this.getFieldValueFromItem(this.item, infoConfig.field)
        
        // 如果字段值为空且有 fallbackFields，尝试使用 fallback 字段
        if (!fieldValue && infoConfig.fallbackFields && Array.isArray(infoConfig.fallbackFields)) {
          for (const fallbackField of infoConfig.fallbackFields) {
            const fallbackValue = this.getFieldValueFromItem(this.item, fallbackField)
            if (fallbackValue) {
              fieldValue = fallbackValue
              break
            }
          }
        }
        
        // 如果是数组，使用连接符连接
        if (Array.isArray(fieldValue)) {
          const joinChar = infoConfig.arrayJoin || '、'
          fieldValue = fieldValue.join(joinChar)
        }
        
        // 应用格式化函数
        if (fieldValue && infoConfig.formatter) {
          fieldValue = this.applyFormatter(fieldValue, infoConfig.formatter)
        }
        
        return {
          field: infoConfig.field,
          label: infoConfig.label,
          value: fieldValue || ''
        }
      }).filter(info => info.value) // 只返回有值的项
    },
    // 根据配置生成数据记录区
    computedDataRecords() {
      if (!this.item) return []
      const config = this.detailPanelConfig
      if (!config?.dataRecords || !Array.isArray(config.dataRecords)) {
        return [] // 如果没有配置，返回空数组，由 computedStats 处理
      }
      
      // 如果资源正在运行，在最前面显示运行状态（从配置中判断）
      const records = []
      if (this.isRunning && config?.showRunningStatus !== false) {
        records.push({ label: '运行状态', value: '▶️ 运行中' })
      }
      
      config.dataRecords.forEach(recordConfig => {
        let fieldValue = this.getFieldValueFromItem(this.item, recordConfig.field)
        
        // 如果是数组，使用连接符连接
        if (Array.isArray(fieldValue)) {
          const joinChar = recordConfig.arrayJoin || '、'
          fieldValue = fieldValue.join(joinChar)
        }
        
        // 应用格式化函数
        if (fieldValue !== undefined && fieldValue !== null && recordConfig.formatter) {
          fieldValue = this.applyFormatter(fieldValue, recordConfig.formatter)
        }
        
        // 如果值为空，使用默认值
        if (fieldValue === undefined || fieldValue === null || fieldValue === '') {
          fieldValue = recordConfig.defaultValue || ''
        }
        
        records.push({
          label: recordConfig.label,
          value: fieldValue
        })
      })
      
      return records.filter(record => record.value !== undefined && record.value !== null && record.value !== '')
    },
    // 统计信息：优先使用配置，如果没有配置返回空数组
    computedStats() {
      if (this.stats.length > 0) {
        return this.stats
      }
      
      // 如果有配置的数据记录，使用配置生成的数据记录
      const configRecords = this.computedDataRecords
      if (configRecords.length > 0) {
        return configRecords
      }
      
      // 如果没有配置，返回空数组（不再提供向后兼容的默认值）
      return []
    },
    computedActions() {
      console.log('📋 [DetailPanel] computedActions 被调用:', {
        type: this.type,
        actions: this.actions,
        actionsIsArray: Array.isArray(this.actions),
        actionsLength: this.actions ? this.actions.length : 0,
        timestamp: new Date().toISOString()
      })
      
      // 如果传递了 actions prop 且不为空，使用传递的 actions
      if (this.actions && Array.isArray(this.actions) && this.actions.length > 0) {
        console.log('📋 [DetailPanel] 使用传递的 actions:', this.actions)
        return this.withArchiveAction(this.actions)
      }
      
      // 尝试从配置中获取按钮组
      const config = this.detailPanelConfig
      console.log('📋 [DetailPanel] 检查配置:', {
        hasConfig: !!config,
        hasActions: !!(config?.actions),
        actionsIsArray: Array.isArray(config?.actions),
        actionsLength: config?.actions?.length || 0,
        actions: config?.actions
      })
      if (config?.actions && Array.isArray(config.actions)) {
        const generatedActions = this.generateActionsFromConfig(config.actions)
        console.log('📋 [DetailPanel] 从配置生成的按钮:', generatedActions)
        return this.withArchiveAction(generatedActions)
      }
      
      // 如果没有配置，返回空数组（不再提供向后兼容的默认值）
      console.log('📋 [DetailPanel] 没有配置的 actions，返回空数组')
      return this.withArchiveAction([])
    },
    hasRating() {
      // 判断是否有评价数据（有星级或评论）
      const rating = this.item?.rating?.value ?? this.item?.rating
      const comment = this.item?.comment?.value ?? this.item?.comment
      const notes = this.item?.notes?.value ?? this.item?.notes
      return (rating && rating > 0) || comment || notes
    },
    showFileError() {
      // 从配置中判断是否需要检查文件存在性
      const config = this.detailPanelConfig
      if (config?.checkFileExists === false) {
        return false
      }
      // 检查 fileExists 属性，如果明确为 false 则显示错误
      const fileExists = this.item?.fileExists?.value ?? this.item?.fileExists
      if (fileExists === false) {
        return true
      }
      return false
    }
  },
  methods: {
    close() {
      this.$emit('close')
    },
    /**
     * 安全获取字段值
     * 如果字段是 ResourceField，返回其 value；否则直接返回字段值
     * 如果值是对象（非原始类型），返回 undefined，避免显示 JSON
     */
    getFieldValue(field) {
      if (!field) return undefined
      // 如果是 ResourceField，提取 value
      if (field && typeof field === 'object' && 'value' in field) {
        const value = field.value
        // 如果 value 是原始类型（字符串、数字、布尔值），返回它
        if (value !== undefined && value !== null && 
            (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || Array.isArray(value))) {
          return value
        }
        // 如果 value 是对象，返回 undefined（不显示）
        return undefined
      }
      // 如果字段本身就是原始类型，直接返回
      if (typeof field === 'string' || typeof field === 'number' || typeof field === 'boolean' || Array.isArray(field)) {
        return field
      }
      // 如果是对象，返回 undefined（不显示）
      return undefined
    },
    /**
     * 获取开发商显示文本
     * 支持 developers（数组）和 developer（字符串）两种格式
     */
    getDevelopersDisplay(item) {
      // 优先检查 developers（数组）
      const developers = item?.developers?.value ?? item?.developers
      if (developers && Array.isArray(developers) && developers.length > 0) {
        return developers.join('、')
      }
      // 兼容 developer（字符串）
      const developer = item?.developer?.value ?? item?.developer
      if (developer && typeof developer === 'string') {
        return developer
      }
      return ''
    },
    async handleFavoriteClick() {
      // 检查 item 是否存在，避免在面板关闭时触发更新
      const itemId = this.item?.id?.value ?? this.item?.id
      if (!this.item || !itemId) {
        return
      }
      
      // 如果提供了统一的更新函数，直接调用
      if (this.onUpdateResource && typeof this.onUpdateResource === 'function') {
        try {
          const currentFavorite = this.item.isFavorite?.value ?? this.item.isFavorite
          const newFavoriteStatus = !currentFavorite
          await this.onUpdateResource(itemId, { isFavorite: newFavoriteStatus })
          // 立即更新UI
          if (this.item.isFavorite?.value !== undefined) {
            this.item.isFavorite.value = newFavoriteStatus
          } else {
            this.item.isFavorite = newFavoriteStatus
          }
        } catch (error) {
          console.error('切换收藏状态失败:', error)
        }
      } else {
        // 否则 emit 事件（向后兼容）
        this.$emit('toggle-favorite', this.item)
      }
    },
    /**
     * 处理 overlay 区域的 mousedown 事件
     * 使用 mousedown 而不是 click，避免在复制文字时（鼠标在外部区域释放）误关闭
     * 这样只有在外部区域按下鼠标时才会关闭，符合常见软件的交互习惯
     */
    handleOverlayMouseDown(event) {
      // 只在 overlay 背景上按下鼠标时才关闭（不是 content 区域）
      // event.target 是 overlay 本身，而不是 content
      if (event.target === event.currentTarget) {
        this.close()
      }
    },
    handleAction(actionKey) {
      const itemId = this.item?.id?.value ?? this.item?.id
      const itemName = this.item?.name?.value ?? this.item?.name
      console.log('📋 [DetailPanel] handleAction 被调用:', {
        actionKey,
        type: this.type,
        item: this.item ? { id: itemId, name: itemName } : null,
        actions: this.actions,
        computedActions: this.computedActions,
        timestamp: new Date().toISOString()
      })
      this.$emit('action', actionKey, this.item)
      console.log('📋 [DetailPanel] action 事件已发出:', actionKey)
    },
    async handleRatingChange(rating) {
      // 检查 item 是否存在，避免在面板关闭时触发更新
      const itemId = this.item?.id?.value ?? this.item?.id
      if (!this.item || !itemId) {
        return
      }
      
      // 如果提供了统一的更新函数，直接调用
      if (this.onUpdateResource && typeof this.onUpdateResource === 'function') {
        try {
          await this.onUpdateResource(itemId, { rating })
          // 立即更新UI
          if (this.item.rating?.value !== undefined) {
            this.item.rating.value = rating
          } else {
            this.item.rating = rating
          }
        } catch (error) {
          console.error('更新评分失败:', error)
        }
      } else {
        // 否则 emit 事件（向后兼容）
        this.$emit('update-rating', rating, this.item)
      }
    },
    /**
     * 按资源种类选择完成说法。
     * 游戏是玩完，小说是读完，音频是听完，看起来的作品是看完，其余用完成。
     * @returns {{ idle: string, done: string }} 未完成和已完成两句文案
     */
    completionCopy() {
      const kind = String(this.getFieldValue(this.item?.resourceType) || this.type || '').toLowerCase()
      if (kind === 'game') return { idle: '标记为已玩完', done: '已玩完' }
      if (kind === 'novel') return { idle: '标记为已读完', done: '已读完' }
      if (kind === 'audio' || kind === 'audiofolder') return { idle: '标记为已听完', done: '已听完' }
      if (kind === 'software' || kind === 'other' || kind === 'file') return { idle: '标记为已完成', done: '已完成' }
      return { idle: '标记为已看完', done: '已看完' }
    },
    /**
     * 把一个字段写回当前详情项。
     * 存档里的字段是带 value 的对象，直接改 value，界面才会马上换成新状态。
     * @param fieldName 字段名
     * @param value 新的值
     */
    assignItemField(fieldName, value) {
      if (!this.item) return
      const field = this.item[fieldName]
      if (field && typeof field === 'object' && 'value' in field) {
        field.value = value
        return
      }
      this.item[fieldName] = value
    },
    /**
     * 点亮或取消完成标记。
     * 只有从没有标记变成已完成时才放烟花。取消是改错了，不需要再庆祝一次。
     */
    async handleFinishedToggle() {
      const itemId = this.item?.id?.value ?? this.item?.id
      if (!this.item || !itemId) return
      const nextFinished = !this.isFinished
      const finishedAt = nextFinished ? new Date().toISOString() : ''
      if (this.onUpdateResource && typeof this.onUpdateResource === 'function') {
        try {
          await this.onUpdateResource(itemId, { finished: nextFinished, finishedAt })
          this.assignItemField('finished', nextFinished)
          this.assignItemField('finishedAt', finishedAt)
        } catch (error) {
          console.error('更新完成标记失败:', error)
          return
        }
      } else {
        this.assignItemField('finished', nextFinished)
        this.assignItemField('finishedAt', finishedAt)
        this.$emit('update-finished', nextFinished, this.item)
      }
      if (!nextFinished) return
      this.completionPopping = true
      playCompletionCelebration()
      window.setTimeout(() => {
        this.completionPopping = false
      }, 700)
    },
    /**
     * 把程序自带图标存成这条资源的封面。
     * 先取出较大的图标，再走原来的封面保存：复制进存档目录，详情和卡片都用这张图。
     */
    async useAppIconAsCover() {
      const itemId = this.item?.id?.value ?? this.item?.id
      const filePath = this.appExecutablePath
      if (!this.item || !itemId || !filePath || this.appIconCoverLoading) return
      if (!window.electronAPI?.getFileIcon) {
        notify.toast('warning', '无法读取图标', '当前环境不支持读取程序图标')
        return
      }
      this.appIconCoverLoading = true
      try {
        const result = await window.electronAPI.getFileIcon(filePath, 256)
        if (!result?.success || !result.icon) {
          notify.toast('warning', '无法读取图标', result?.error || '没有读到这个程序的图标')
          return
        }
        if (this.item.coverPath && typeof this.item.coverPath === 'object' && 'value' in this.item.coverPath) {
          this.item.coverPath.value = result.icon
        } else {
          this.item.coverPath = result.icon
        }
        if (typeof this.onUpdateResource === 'function') {
          await this.onUpdateResource(itemId, { coverPath: result.icon })
        }
        notify.toast('success', '封面已更新', '已使用程序自带的图标作为封面')
      } catch (error) {
        console.error('使用应用图标作为封面失败:', error)
        notify.toast('error', '封面更新失败', '读取程序图标时出错了')
      } finally {
        this.appIconCoverLoading = false
      }
    },
    async handleCommentChange(comment) {
      // 检查 item 是否存在，避免在面板关闭时触发更新
      const itemId = this.item?.id?.value ?? this.item?.id
      if (!this.item || !itemId) {
        return
      }
      
      // 如果提供了统一的更新函数，直接调用
      if (this.onUpdateResource && typeof this.onUpdateResource === 'function') {
        try {
          await this.onUpdateResource(itemId, { comment })
          // 立即更新UI
          if (this.item.comment?.value !== undefined) {
            this.item.comment.value = comment
          } else {
            this.item.comment = comment
          }
        } catch (error) {
          console.error('更新评论失败:', error)
        }
      } else {
        // 否则 emit 事件（向后兼容）
        this.$emit('update-comment', comment, this.item)
      }
    },
    isArchiveFile(filePath) {
      if (!filePath || typeof filePath !== 'string') return false
      // 分卷不能直接运行，和 zip、rar 一样先提示解压。
      return isArchiveName(filePath)
    },
    /**
     * 这种资源加载失败时该显示的默认图。
     * 电影用自己的默认视频图，不要一律落到通用占位图。
     * @returns {string}
     */
    coverFallback() {
      const fromConfig = this.detailPanelConfig?.defaultImage
      if (typeof fromConfig === 'string' && fromConfig.trim()) return fromConfig
      const fromClass = this.item?.constructor?.getDefaultIcon
      if (typeof fromClass === 'function') {
        const icon = fromClass.call(this.item.constructor)
        if (typeof icon === 'string' && icon.trim()) return icon
      }
      return './default-image.png'
    },
    /**
     * 把本地图片读成 data URL。读不到就返回空字符串，不拼 file://。
     * 页面跑在 http 上时，file:// 会被拦下，加载失败后又会把封面改回默认图。
     * @param {string} filePath 本地路径
     * @returns {Promise<string>}
     */
    async readCoverAsDataUrl(filePath) {
      if (!filePath || typeof filePath !== 'string') return ''
      if (/^(https?:|data:|blob:|archive:)/i.test(filePath)) return filePath
      if (!window.electronAPI?.readFileAsDataUrl) return ''
      const dataUrl = await window.electronAPI.readFileAsDataUrl(filePath)
      return typeof dataUrl === 'string' ? dataUrl : ''
    },
    /**
     * 换详情页左侧正在显示的封面，并丢掉上一张图的元素。
     * 旧图片的失败事件如果晚到，会改到已经卸载的元素上，不会把新封面盖掉。
     * @param {string} src 新的图片地址
     */
    setDetailCoverSrc(src) {
      if (this.detailCoverSrc === src) return
      this.detailCoverSrc = src
      this.detailCoverKey += 1
    },
    /**
     * 把封面路径解析成详情页能显示的图片地址。
     * 电影自动封面是 Video/Covers 下的相对路径。先拼到存档目录，再读成 data URL，和卡片同一条路。
     * 拼出来的路径读不到时，再试原始路径，避免存档目录重复拼接后丢图。
     * @param imagePath 封面原始路径
     */
    async loadDetailCover(imagePath) {
      const fallback = this.coverFallback()
      const pathText = typeof imagePath === 'string' ? imagePath.trim() : ''
      this.detailCoverRequestPath = pathText
      if (!pathText) {
        this.setDetailCoverSrc(fallback)
        return
      }
      if (/^(https?:|data:|blob:|archive:)/i.test(pathText)) {
        this.setDetailCoverSrc(pathText)
        return
      }
      try {
        const fullPath = await coverManager.getCoverUrl(pathText)
        if (this.detailCoverRequestPath !== pathText) return
        let dataUrl = await this.readCoverAsDataUrl(fullPath)
        if (!dataUrl && fullPath !== pathText) {
          dataUrl = await this.readCoverAsDataUrl(pathText)
        }
        if (this.detailCoverRequestPath !== pathText) return
        this.setDetailCoverSrc(dataUrl || fallback)
      } catch (error) {
        console.error('详情页封面加载失败:', error)
        if (this.detailCoverRequestPath === pathText) {
          this.setDetailCoverSrc(fallback)
        }
      }
    },
    resolveImage(imagePath) {
      // 如果传入的是 ResourceField 对象，提取其 value
      if (imagePath?.value !== undefined) {
        imagePath = imagePath.value
      }
      
      // 获取配置（只获取一次）
      const config = this.detailPanelConfig
      
      // 空值返回默认图片（从配置中读取，如果没有配置使用通用默认图片）
      if (!imagePath || (typeof imagePath === 'string' && imagePath.trim() === '')) {
        return config?.defaultImage || './default-image.png'
      }
      
      // 网络资源直接返回
      if (typeof imagePath === 'string' && (imagePath.startsWith('http://') || imagePath.startsWith('https://'))) {
        return imagePath
      }
      
      // 已是 data: 或 file: 直接返回
      if (typeof imagePath === 'string' && (imagePath.startsWith('data:') || imagePath.startsWith('file:'))) {
        return imagePath
      }
      
      // 对于视频缩略图，从配置中判断是否需要特殊处理
      if (config?.useVideoThumbnail === true) {
        return this.resolveVideoThumbnail(imagePath)
      }
      
      // 回退：尝试 file://，正确处理中文路径
      try {
        // 将反斜杠转换为正斜杠，并确保路径以 / 开头（Windows 盘符处理）
        const normalized = String(imagePath).replace(/\\/g, '/').replace(/^([A-Za-z]:)/, '/$1')
        
        // 对路径进行编码，处理中文和特殊字符
        const encoded = normalized.split('/').map(seg => {
          if (seg.includes(':')) {
            // 处理 Windows 盘符（如 C:）
            return seg
          }
          return encodeURIComponent(seg)
        }).join('/')
        
        return `file://${encoded}`
      } catch (error) {
        console.error('构建文件URL失败:', error)
        // 降级处理：简单拼接
        const normalizedPath = String(imagePath).replace(/\\/g, '/')
        return `file:///${normalizedPath}`
      }
    },
    resolveVideoThumbnail(thumbnail) {
      // 处理视频缩略图路径，参考VideoView.vue的逻辑
      if (!thumbnail) {
        return './default-video.png'
      }
      
      // 相对路径处理（以 SaveData 开头）
      if (thumbnail.startsWith('SaveData/')) {
        const normalized = thumbnail.replace(/\\/g, '/')
        // 对相对路径也进行编码，处理中文和特殊字符
        const encoded = normalized.split('/').map(seg => {
          return encodeURIComponent(seg)
        }).join('/')
        return `file:///${encoded}`
      }
      
      // 绝对路径处理
      if (thumbnail.includes(':')) {
        const normalized = thumbnail.replace(/\\/g, '/').replace(/^([A-Za-z]:)/, '/$1')
        const encoded = normalized.split('/').map(seg => {
          if (seg.includes(':')) return seg
          return encodeURIComponent(seg)
        }).join('/')
        return `file://${encoded}`
      }
      
      // 其他情况直接返回
      return thumbnail
    },
    /**
     * 封面图片加载失败时换默认图。
     * 已经显示的是读出来的封面时不再改地址。旧图的失败事件不该把新封面盖掉。
     * @param {Event} event 图片错误事件
     */
    handleImageError(event) {
      if (!event?.target?.isConnected) return
      const intended = typeof this.detailCoverSrc === 'string' ? this.detailCoverSrc : ''
      if (intended.startsWith('data:') || intended.startsWith('blob:') || intended.startsWith('http')) {
        return
      }
      const fallback = this.coverFallback()
      if (this.detailCoverSrc === fallback) return
      this.setDetailCoverSrc(fallback)
    },
    formatDate(date) {
      if (!date) return '未知'
      try {
        return new Date(date).toLocaleDateString('zh-CN')
      } catch {
        return '未知'
      }
    },
    /** 网站状态：能打开 / 打不开 / 未检测 */
    formatWebsiteStatus(status) {
      return websiteStatusText(status)
    },
    formatPlayTime(seconds) {
      if (!seconds || seconds === 0) return '0 分钟'
      const hours = Math.floor(seconds / 3600)
      const minutes = Math.floor((seconds % 3600) / 60)
      if (hours > 0) {
        return `${hours} 小时 ${minutes} 分钟`
      }
      return `${minutes} 分钟`
    },
    formatLastPlayed(date) {
      if (!date) return '从未游玩'
      try {
        return new Date(date).toLocaleDateString('zh-CN')
      } catch {
        return '未知'
      }
    },
    formatFirstPlayed(date) {
      if (!date) return '从未游玩'
      try {
        return new Date(date).toLocaleDateString('zh-CN')
      } catch {
        return '未知'
      }
    },
    /**
     * 从 item 中获取字段值（支持 ResourceField 和普通值）
     */
    getFieldValueFromItem(item, fieldName) {
      if (!item || !fieldName) return undefined
      const field = item[fieldName]
      return this.getFieldValue(field)
    },
    /**
     * 把一个客观字段收成详情里的一行。
     * 类字段优先，没有再看页面另存的字段。空着也保留这一行，避免发行商这类信息直接消失。
     * @param {{ key: string, label: string, editor: string, info: object|undefined }} entry 字段定义
     * @returns {{ key: string, label: string, value: string, empty: boolean }}
     */
    formatObjectiveLine(entry) {
      const info = entry.info
      /** 空字符串和空数组都当成还没填，才能继续找备用字段。 */
      const isBlank = (candidate) => candidate === undefined || candidate === null || candidate === '' || (Array.isArray(candidate) && candidate.length === 0)
      let value = this.getFieldValueFromItem(this.item, entry.key)
      if (isBlank(value) && info?.fallbackFields) {
        for (const fallback of info.fallbackFields) {
          const next = this.getFieldValueFromItem(this.item, fallback)
          if (!isBlank(next)) {
            value = next
            break
          }
        }
      }
      if (isBlank(value) && this.item?.retainedFields) {
        const retained = this.item.retainedFields[entry.key]
        if (!isBlank(retained)) value = retained
      }
      const label = info?.label || entry.label || entry.key
      if (Array.isArray(value)) {
        const text = value.filter(item => item != null && String(item).trim() !== '').join(info?.arrayJoin || '、')
        return { key: entry.key, label, value: text, empty: text === '' }
      }
      if (entry.editor === 'yesno' || value === true || value === false) {
        const yes = value === true || value === '是' || value === 'true'
        return { key: entry.key, label, value: yes ? '是' : '否', empty: false }
      }
      if (value === undefined || value === null || value === '') {
        return { key: entry.key, label, value: '', empty: true }
      }
      return { key: entry.key, label, value: String(value), empty: false }
    },
    /**
     * 应用格式化函数
     */
    applyFormatter(value, formatterName) {
      if (!formatterName || !value) return value
      
      // 格式化函数映射
      const formatters = {
        formatPlayTime: this.formatPlayTime,
        formatLastPlayed: this.formatLastPlayed,
        formatFirstPlayed: this.formatFirstPlayed,
        formatDate: this.formatDate,
        formatWebsiteStatus: this.formatWebsiteStatus
      }
      
      const formatter = formatters[formatterName]
      if (formatter && typeof formatter === 'function') {
        return formatter(value)
      }
      
      return value
    },
    /**
     * 获取客观信息区的 CSS 类名（根据字段名）
     */
    getObjectiveInfoClass(fieldName) {
      // 根据字段名返回对应的 CSS 类
      const classMap = {
        'author': 'detail-author',
        'developers': 'detail-developer',
        'developer': 'detail-developer',
        'publisher': 'detail-publisher',
        'engine': 'detail-engine',
        'resourcePath': 'detail-folder',
        'executablePath': 'detail-folder',
        'filePath': 'detail-folder',
        'folderPath': 'detail-folder',
        'url': 'detail-folder'
      }
      return classMap[fieldName] || 'detail-info-item'
    },
    /**
     * 在「编辑信息」旁边放上「修改数据」。
     * 放在详情里统一加，这样每种资源不用各写一遍。介绍和游玩记录分开改。
     * @param {Array} actions 原来的按钮
     * @returns {Array} 加上修改数据之后的按钮
     */
    withArchiveAction(actions) {
      if (!this.item) return actions
      if (actions.some(action => action.key === 'edit-archive')) return actions
      const archiveAction = {
        key: 'edit-archive',
        icon: '📝',
        label: '修改数据',
        class: 'btn-archive'
      }
      const next = actions.slice()
      const editIndex = next.findIndex(action => action.key === 'edit')
      if (editIndex >= 0) next.splice(editIndex + 1, 0, archiveAction)
      else next.push(archiveAction)
      return next
    },
    /**
     * 根据配置生成按钮组
     */
    generateActionsFromConfig(actionsConfig) {
      if (!this.item) return []
      
      const actions = []
      
      actionsConfig.forEach(actionConfig => {
        // 检查显示条件
        if (actionConfig.showCondition) {
          const condition = actionConfig.showCondition
          
          // cbr/cbz 才显示「用默认程序打开」「用指定程序打开」。文件夹没有系统关联可打开的单个压缩包。
          if (condition.onlyComicArchive) {
            const resourcePath = this.item?.resourcePath?.value ?? this.item?.resourcePath ?? ''
            const pathText = typeof resourcePath === 'string' ? resourcePath.trim() : ''
            if (!/\.(cbr|cbz)$/i.test(pathText)) {
              return
            }
          }

          // 检查是否为压缩包
          if (condition.notArchive) {
            const resourcePath = this.item?.resourcePath?.value ?? this.item?.resourcePath ?? 
                                this.item?.executablePath?.value ?? this.item?.executablePath
            const itemIsArchive = this.item?.isArchive?.value ?? this.item?.isArchive
            const isArchive = itemIsArchive || (resourcePath && this.isArchiveFile(resourcePath))
            if (isArchive) {
              return // 跳过这个按钮
            }
          }
          
          // 检查运行状态替代按钮
          if (condition.runningAlternative && this.isRunning) {
            actions.push(condition.runningAlternative)
            return
          }
        }
        
        // 添加按钮
        actions.push({
          key: actionConfig.key,
          icon: actionConfig.icon,
          label: actionConfig.label,
          class: actionConfig.class
        })
      })
      
      return actions
    }
  }
}
</script>

<style scoped>
/* 详情面板样式 */
.detail-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(15, 18, 24, 0.62);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 24px;
}

.detail-content {
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: 18px;
  /* 面板加宽，让 16:9 大图有足够的横向面积。 */
  width: min(1120px, 100%);
  max-height: min(92vh, 100%);
  overflow: auto;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.28);
  transition: background-color 0.3s ease;
}

.detail-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-color);
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--bg-secondary);
}

.detail-favorite {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: var(--text-secondary);
  transition: all 0.3s ease;
  padding: 5px;
  line-height: 1;
  flex-shrink: 0;
}

.detail-favorite:hover {
  color: #fbbf24;
  transform: scale(1.1);
}

.detail-favorite.favorited {
  color: #fbbf24;
}

.detail-close {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: var(--text-secondary);
  transition: color 0.3s ease;
  flex-shrink: 0;
  margin-left: auto;
  padding: 4px 6px;
}

.detail-close:hover {
  color: var(--text-primary);
}

.detail-body {
  display: grid;
  /* 左列封面按 16:9 放，右列只放文字和按钮。两列顶部对齐，互不撑高。 */
  grid-template-columns: minmax(300px, 420px) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  padding: 20px 24px 26px;
}

.detail-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.detail-image {
  width: 100%;
  aspect-ratio: 16 / 9;
  height: auto;
  border-radius: 12px;
  overflow: hidden;
  position: relative;
  background: color-mix(in srgb, var(--text-primary) 8%, var(--bg-tertiary));
  border: 1px solid var(--border-color);
}

.detail-image img {
  width: 100%;
  height: 100%;
  /* 完整显示截图。竖向封面留在画面中间。 */
  object-fit: contain;
}

.btn-app-icon-cover {
  width: 100%;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-color);
  background: var(--bg-tertiary);
  color: var(--text-primary);
  cursor: pointer;
  font-size: 13px;
}

.btn-app-icon-cover:hover:not(:disabled) {
  background: var(--bg-secondary);
}

.btn-app-icon-cover:disabled {
  opacity: 0.6;
  cursor: default;
}

.file-error-icon {
  position: absolute;
  top: 10px;
  left: 10px;
  background: #ef4444;
  color: white;
  border-radius: 50%;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: bold;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  z-index: 10;
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.8;
    transform: scale(1.05);
  }
}

.detail-info {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  overflow-wrap: break-word;
}

.detail-title {
  flex: 1;
  min-width: 0;
  color: var(--text-primary);
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1.3;
  margin: 0;
  transition: color 0.3s ease;
  display: flex;
  align-items: center;
  gap: 10px;
}

.detail-title__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.resource-type-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  font-size: 0.75rem;
  font-weight: 500;
  background: var(--accent-color);
  color: var(--text-on-accent, #fff);
  border-radius: var(--radius-md);
  white-space: nowrap;
  flex-shrink: 0;
}

.detail-author,
.detail-developer {
  color: var(--text-secondary);
  font-size: 0.95rem;
  margin: 0;
  transition: color 0.3s ease;
}

.detail-info-item {
  color: var(--text-secondary);
  font-size: 0.95rem;
  line-height: 1.5;
  margin: 0;
  transition: color 0.3s ease;
}

.info-label {
  font-weight: 600;
  color: var(--text-primary);
}

.detail-publisher {
  color: var(--text-tertiary);
  font-size: 0.95rem;
  margin: 0;
  font-style: italic;
  transition: color 0.3s ease;
}

.detail-engine {
  color: var(--text-tertiary);
  font-size: 0.95rem;
  margin: 0;
  transition: color 0.3s ease;
}

.detail-engine .engine-label {
  font-weight: 600;
  color: var(--text-secondary);
}

.detail-folder {
  color: var(--text-tertiary);
  font-size: 0.85rem;
  margin: 0;
  word-break: break-all; /* 允许在任意字符间换行 */
  overflow-wrap: break-word; /* 允许在单词内部换行 */
  word-wrap: break-word; /* 兼容旧浏览器 */
  line-height: 1.4;
  transition: color 0.3s ease;
  white-space: normal; /* 确保允许换行 */
  max-width: 100%; /* 确保不超过容器宽度 */
}

.detail-block {
  margin: 0;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border-radius: 12px;
  border: 1px solid var(--border-color);
}

.detail-block__title {
  margin: 0 0 12px;
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 650;
}

.detail-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px 16px;
  margin: 0;
}

.detail-facts dt {
  margin: 0;
  color: var(--text-secondary);
  font-weight: 600;
}

.detail-facts dd {
  margin: 0;
  color: var(--text-primary);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.detail-facts dd.is-empty {
  color: var(--text-tertiary);
}

.detail-block .detail-stats {
  padding: 0;
  background: transparent;
  border: none;
}

.detail-page-fields {
  margin-bottom: 16px;
}

.page-field-line {
  margin: 0 0 8px;
  color: var(--text-primary);
  line-height: 1.5;
  word-break: break-word;
}

.detail-description {
  margin: 0;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border-radius: 12px;
  border: 1px solid var(--border-color);
  transition: background-color 0.3s ease;
}

.description-title {
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 8px 0;
  transition: color 0.3s ease;
}

.description-content {
  color: var(--text-secondary);
  font-size: 0.95rem;
  line-height: 1.65;
  margin: 0;
  white-space: pre-wrap;
  transition: color 0.3s ease;
  /* 简介再长也只在这块里滚，不再把整个详情撑得比窗口还高。 */
  max-height: 240px;
  overflow-y: auto;
}

.detail-tags {
  margin: 0;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border-radius: 12px;
  border: 1px solid var(--border-color);
  transition: background-color 0.3s ease;
}

.tags-title {
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 10px 0;
  transition: color 0.3s ease;
}

.tags-container {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}


.detail-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 18px;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  transition: background-color 0.3s ease;
  margin: 0;
  height: fit-content;
}

.stat-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.stat-label {
  color: var(--text-secondary);
  font-size: 0.9rem;
  font-weight: 500;
  transition: color 0.3s ease;
}

.stat-value {
  color: var(--text-primary);
  font-size: 1.1rem;
  font-weight: 600;
  transition: color 0.3s ease;
}

.detail-actions {
  grid-column: 1 / -1;
  display: flex;
  gap: 8px;
}

.detail-actions > button {
  flex: 1 1 0;
  width: auto;
  min-width: 0;
  min-height: 44px;
  padding: 8px 6px;
  justify-content: center;
  border-radius: 10px;
  text-align: center;
  line-height: 1.25;
  white-space: normal;
}


.btn-stop-game {
  background: #ef4444;
  color: white;
  border: none;
  padding: 12px 24px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 0.3s ease;
  flex: 1;
  justify-content: center;
}

.btn-stop-game:hover {
  background: #dc2626;
}


.btn-open-folder {
  background: var(--bg-tertiary);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-open-folder:hover {
  background: var(--bg-secondary);
}

.btn-open {
  background: var(--accent-color);
  color: var(--text-on-accent, #fff);
  border: none;
  padding: 12px 24px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 0.3s ease;
  flex: 1;
  justify-content: center;
}

.btn-open:hover {
  background: var(--accent-hover);
}

.btn-update-duration {
  background: #17a2b8;
  color: white;
  border: none;
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-update-duration:hover {
  background: #138496;
  transform: translateY(-1px);
}

.btn-visit {
  background: var(--accent-color);
  color: var(--text-on-accent, #fff);
  border: none;
  padding: 12px 24px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 0.3s ease;
  flex: 1;
  justify-content: center;
}

.btn-visit:hover {
  background: var(--accent-hover);
}

.btn-refresh-favicon {
  background: #28a745;
  color: white;
  border: none;
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-refresh-favicon:hover {
  background: #218838;
  transform: translateY(-1px);
}

.btn-edit {
  background: var(--bg-tertiary);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-edit:hover {
  background: var(--bg-secondary);
}

.btn-archive {
  background: var(--bg-tertiary);
  color: var(--text-primary);
  border: 1px solid var(--accent-color);
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-archive:hover {
  background: var(--bg-secondary);
}


.btn-remove {
  background: #fee2e2;
  color: #dc2626;
  border: 1px solid #fecaca;
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-remove:hover {
  background: #fecaca;
}

.btn-add-to-playlist {
  background: #28a745;
  color: white;
  border: none;
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.btn-add-to-playlist:hover {
  background: #218838;
  transform: translateY(-1px);
}



.btn-icon {
  font-size: 1rem;
}

.detail-rating {
  width: 100%;
  padding: 14px 16px;
  background: var(--bg-tertiary);
  border-radius: 12px;
  border: 1px solid var(--border-color);
  transition: background-color 0.3s ease;
}

.rating-title {
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 600;
  margin: 0 0 12px 0;
  transition: color 0.3s ease;
}

.completion-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 999px;
  border: 1px dashed var(--accent-color);
  background: var(--bg-secondary);
  color: var(--text-primary);
  font-size: 0.95rem;
  font-weight: 650;
  letter-spacing: 0.04em;
  cursor: pointer;
  user-select: none;
  transition: transform 0.2s ease, background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.completion-mark:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
}

.completion-mark__seal {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--accent-color) 22%, var(--bg-secondary));
  color: var(--text-primary);
  font-size: 0.85rem;
}

.completion-mark--done {
  border-style: solid;
  border-color: #e8b931;
  background: linear-gradient(180deg, #fff6d8 0%, #ffe7a3 100%);
  color: #6a4b08;
  box-shadow: 0 8px 18px rgba(232, 185, 49, 0.28);
}

.completion-mark--done .completion-mark__seal {
  background: #6a4b08;
  color: #fff6d8;
}

.completion-mark--pop {
  animation: completion-pop 0.65s ease;
}

@keyframes completion-pop {
  0% { transform: scale(0.92); }
  45% { transform: scale(1.06); }
  100% { transform: scale(1); }
}

.completion-mark__time {
  margin: 8px 0 0;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 0.8rem;
}

.rating-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}


.comment-content {
  color: var(--text-secondary);
  font-size: 0.95rem;
  line-height: 1.6;
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  transition: color 0.3s ease;
}

.extra-section {
  border-top: 1px solid var(--border-color);
  padding: 20px;
}

/* 窄窗口时改成上下排，封面仍保持 16:9。 */
@media (max-width: 860px) {
  .detail-overlay {
    padding: 12px;
  }

  .detail-content {
    max-height: 100%;
  }

  .detail-body {
    grid-template-columns: 1fr;
    gap: 18px;
    padding: 16px;
  }

  .detail-stats {
    grid-template-columns: 1fr;
  }
}
</style>

