import { buildShareUrl, decodePayload, encodePayload } from './encode'
import { createGlyph, faceLabel, seedBaseGlyphs, wrapAngle } from './treeLayout'
import { TreeView } from './treeView'
import type { CardPayload, Experiments, Glyph, GlyphMotion, Step } from './types'
import { DEFAULT_EXPERIMENTS, GLYPH_COLORS } from './types'

const PRESETS = ['merry', 'love', 'noel', '★', '·', '별', '눈', '함께', '고마워'] as const
const MOTIONS: { id: GlyphMotion; label: string }[] = [
  { id: 'sway', label: '흔들림' },
  { id: 'orbit', label: '궤도' },
  { id: 'pulse', label: '숨결' },
  { id: 'still', label: '정지' },
]

export class App {
  private root: HTMLElement
  private step: Step = 'decorate'
  private glyphs: Glyph[] = seedBaseGlyphs()
  private selectedId: string | null = null
  private pendingWord: string | null = null
  private sway = 0.45
  private sparkle = 0.35
  private motionOpen = false
  private labOpen = false
  private experiments: Experiments = { ...DEFAULT_EXPERIMENTS }
  private viewRotation = 0
  private to = ''
  private message = ''
  private from = ''
  private tree: TreeView | null = null
  private toastTimer = 0

  constructor(root: HTMLElement) {
    this.root = root
  }

  async start() {
    const payload = await decodePayload(window.location.hash)
    if (payload) {
      this.applyPayload(payload)
      this.step = 'receive'
    }
    this.render()
  }

  private applyPayload(p: CardPayload) {
    this.glyphs = p.glyphs.map((g) => ({
      ...g,
      angle: g.angle ?? 0,
      color: g.color ?? '#efe6d6',
      motion: g.motion ?? 'sway',
      alpha: g.alpha ?? 1,
    }))
    this.viewRotation = 0
    this.to = p.to
    this.message = p.message
    this.from = p.from
    this.sway = p.sway
    this.sparkle = p.sparkle
    this.experiments = { ...DEFAULT_EXPERIMENTS, ...p.experiments }
  }

  private payload(): CardPayload {
    return {
      v: 1,
      glyphs: this.glyphs,
      to: this.to.trim(),
      message: this.message.trim(),
      from: this.from.trim(),
      scatter: 0.4,
      sway: this.sway,
      sparkle: this.sparkle,
      experiments: this.experiments,
    }
  }

  private render() {
    this.tree?.stop()
    this.tree = null

    const showMessageOverlay = this.step === 'receive' || this.step === 'preview'
    const placeHint = this.experiments.freePlace
      ? '원하는 위치를 눌러 주세요 (화면 전체)'
      : '지금 보이는 면에 붙어요 · 트리 안쪽을 탭'

    this.root.innerHTML = `
      <header class="topbar">
        <div>
          <p class="brand-eyebrow">Christmas letter card</p>
          <h1 class="brand">Letter <span>Tree</span></h1>
          ${this.step !== 'receive' ? this.progressHtml() : '<p class="step-hint">도착한 카드</p>'}
        </div>
      </header>
      <div class="stage-wrap">
        <div class="stage ${this.pendingWord ? 'is-placing' : ''}" id="stage">
          <canvas id="tree-canvas" aria-label="글자 트리"></canvas>
          <div class="rotate-bar" id="rotate-bar">
            <button type="button" class="btn ghost rotate-btn" id="rot-left" aria-label="왼쪽으로 돌리기">‹</button>
            <div class="rotate-meta">
              <span id="face-label">${faceLabel(this.viewRotation)}</span>
              <input type="range" id="rot-slider" min="0" max="360" value="${Math.round(((this.viewRotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI))}" aria-label="트리 회전" />
            </div>
            <button type="button" class="btn ghost rotate-btn" id="rot-right" aria-label="오른쪽으로 돌리기">›</button>
            <button type="button" class="btn ghost" id="flip-back">뒷면</button>
          </div>
          <div class="stage-hint ${this.pendingWord ? '' : 'hidden'}" id="stage-hint">
            <strong>「${this.escape(this.pendingWord ?? '')}」</strong> ${placeHint}
            <button type="button" class="hint-cancel" id="cancel-place">취소</button>
          </div>
          <div class="receive-copy ${showMessageOverlay ? '' : 'hidden'}" id="receive-copy">
            <p class="to">${this.escape(this.to ? `To. ${this.to}` : '')}</p>
            <p class="msg">${this.escape(this.message || (this.step === 'preview' ? '메시지를 적어 보세요.' : '따뜻한 연말 보내요.'))}</p>
            <p class="from">${this.escape(this.from ? `— ${this.from}` : '')}</p>
          </div>
        </div>
      </div>
      <div class="panel">${this.panelHtml()}</div>
      <div class="toast" id="toast" role="status"></div>
    `

    const canvas = this.root.querySelector<HTMLCanvasElement>('#tree-canvas')!
    this.tree = new TreeView(canvas)
    this.tree.setGlyphs(this.glyphs)
    this.tree.setParams({ sway: this.sway, sparkle: this.sparkle })
    this.tree.setExperiments(this.experiments)
    this.tree.setSelected(this.selectedId)
    this.tree.setViewRotation(this.viewRotation)
    this.syncTreeMode()
    this.tree.setHandlers({
      onSelect: (id) => {
        if (this.pendingWord) return
        this.selectedId = id
        this.syncSelectionUi()
      },
      onPlace: (x, y) => this.placePendingAt(x, y),
      onMove: (id, x, y) => this.moveGlyph(id, x, y),
      onOutside: () => this.toast('트리 안쪽을 눌러 주세요 · 실험실에서 자유 배치를 켤 수 있어요'),
      onWheelResize: (id, delta) => this.nudgeGlyph(id, { size: delta }),
      onRotate: (r) => this.onViewRotate(r),
    })
    this.tree.startLoop()
    this.bindPanel()
    this.bindRotateControls()

    if (showMessageOverlay) {
      requestAnimationFrame(() => {
        this.root.querySelector('#receive-copy')?.classList.add('show')
      })
    }
  }

  private progressHtml() {
    const steps: { id: Step; label: string }[] = [
      { id: 'decorate', label: '꾸미기' },
      { id: 'compose', label: '쓰기' },
      { id: 'preview', label: '보내기' },
    ]
    const idx = steps.findIndex((s) => s.id === this.step)
    return `
      <ol class="progress" aria-label="진행 단계">
        ${steps
          .map((s, i) => {
            const state = i < idx ? 'done' : i === idx ? 'current' : ''
            return `<li class="${state}"><span>${i + 1}</span>${s.label}</li>`
          })
          .join('')}
      </ol>
    `
  }

  private syncTreeMode() {
    if (!this.tree) return
    if (this.step === 'decorate' && this.pendingWord) {
      this.tree.setMode('place', this.pendingWord)
    } else if (this.step === 'decorate') {
      this.tree.setMode('select')
    } else {
      this.tree.setMode('view')
    }
  }

  private panelHtml(): string {
    if (this.step === 'decorate') {
      const selected = this.glyphs.find((g) => g.id === this.selectedId)
      return `
        <div class="panel-card">
          <p class="panel-kicker">Step 01</p>
          <h2 class="panel-title">트리를 꾸며 보세요</h2>
          <p class="help">${
            this.pendingWord
              ? '지금 보이는 면에 붙습니다. Esc로 취소할 수 있어요.'
              : '단어를 고르고 위치를 찍으세요. 빈 곳을 <em>살살 밀어</em> 앞·뒷면을 돌릴 수 있어요.'
          }</p>
          <p class="section-label">글자</p>
          <div class="chips" role="list">
            ${PRESETS.map(
              (p) => `
              <button type="button" class="chip ${this.pendingWord === p ? 'is-active' : ''}" data-chip="${p}" ${
                this.pendingWord && this.pendingWord !== p ? 'disabled' : ''
              }>${p}</button>`,
            ).join('')}
          </div>
          <div class="row">
            <input id="custom-word" maxlength="12" placeholder="직접 입력 (이름, 애칭…)" ${
              this.pendingWord ? 'disabled' : ''
            } />
            <button type="button" class="btn primary" id="add-custom" style="flex:0" ${
              this.pendingWord ? 'disabled' : ''
            }>붙이기</button>
          </div>
          <div class="selection-panel ${selected && !this.pendingWord ? '' : 'hidden'}" id="selection-bar">
            ${selected ? this.selectionEditorHtml(selected) : ''}
          </div>
          <details class="motion" id="lab-details" ${this.labOpen ? 'open' : ''}>
            <summary>실험실</summary>
            <div class="lab-grid">
              <label class="toggle"><input type="checkbox" id="exp-free" ${this.experiments.freePlace ? 'checked' : ''}/> 자유 배치 (트리 밖 허용)</label>
              <label class="toggle"><input type="checkbox" id="exp-silhouette" ${this.experiments.showSilhouette ? 'checked' : ''}/> 트리 실루엣</label>
              <label class="toggle"><input type="checkbox" id="exp-snow" ${this.experiments.snow ? 'checked' : ''}/> 눈 내리기</label>
              <label class="toggle"><input type="checkbox" id="exp-trail" ${this.experiments.trail ? 'checked' : ''}/> 드래그 트레일</label>
            </div>
            <div class="lab-actions">
              <button type="button" class="btn ghost" id="spray-word">흩뿌리기</button>
              <button type="button" class="btn ghost" id="randomize-all">랜덤 모션</button>
            </div>
          </details>
          <details class="motion" id="motion-details" ${this.motionOpen ? 'open' : ''}>
            <summary>움직임</summary>
            <div class="sliders">
              <label class="slider-row">흔들림 <input type="range" id="sway" min="0" max="100" value="${Math.round(this.sway * 100)}" /></label>
              <label class="slider-row">반짝임 <input type="range" id="sparkle" min="0" max="100" value="${Math.round(this.sparkle * 100)}" /></label>
            </div>
          </details>
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="reset-tree">초기화</button>
            <button type="button" class="btn primary" id="to-compose">다음 · 메시지</button>
          </div>
        </div>
      `
    }

    if (this.step === 'compose') {
      return `
        <div class="panel-card compose">
          <p class="panel-kicker">Step 02</p>
          <h2 class="panel-title">마음을 적어 주세요</h2>
          <p class="help">카드와 함께 전달될 짧은 인사예요.</p>
          <label for="to">받는 이</label>
          <input id="to" maxlength="24" value="${this.escapeAttr(this.to)}" placeholder="이름" />
          <label for="message">한두 문장 <span class="count" id="msg-count">${this.message.length}/120</span></label>
          <textarea id="message" maxlength="120" placeholder="전하고 싶은 말">${this.escape(this.message)}</textarea>
          <label for="from">보내는 이</label>
          <input id="from" maxlength="24" value="${this.escapeAttr(this.from)}" placeholder="서명" />
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="back-decorate">이전</button>
            <button type="button" class="btn primary" id="to-preview">다음 · 미리보기</button>
          </div>
        </div>
      `
    }

    if (this.step === 'preview') {
      return `
        <div class="panel-card">
          <p class="panel-kicker">Step 03</p>
          <h2 class="panel-title">보낼 준비가 됐어요</h2>
          <p class="help">왼쪽(위) 화면이 상대에게 보이는 카드예요. 링크를 복사해 전해 주세요.</p>
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="back-compose">수정</button>
            <button type="button" class="btn primary" id="copy-link">링크 복사</button>
          </div>
        </div>
      `
    }

    return `
      <div class="panel-card">
        <p class="panel-kicker">For you</p>
        <h2 class="panel-title">도착한 트리 카드</h2>
        <p class="help">이 트리는 당신을 위해 꾸며졌어요. 돌려보며 앞·뒷면을 확인해 보세요.</p>
        <div class="actions sticky-end">
          <button type="button" class="btn primary" id="make-own">나도 만들기</button>
        </div>
      </div>
    `
  }

  private selectionEditorHtml(g: Glyph): string {
    return `
      <div class="sel-head">
        <div>
          <p class="section-label" style="margin:0 0 0.2rem">선택됨</p>
          <strong>${this.escape(g.text)}</strong>
        </div>
        <div class="sel-actions">
          <button type="button" class="btn ghost" id="dup-glyph">복제</button>
          <button type="button" class="btn danger" id="remove-glyph">삭제</button>
        </div>
      </div>
      <p class="section-label">조정</p>
      <div class="sliders">
        <label class="slider-row">크기 <input type="range" id="g-size" min="40" max="220" value="${Math.round(g.size * 100)}" /></label>
        <label class="slider-row">회전 <input type="range" id="g-rot" min="-180" max="180" value="${Math.round(g.rot)}" /></label>
        <label class="slider-row">투명 <input type="range" id="g-alpha" min="20" max="100" value="${Math.round((g.alpha ?? 1) * 100)}" /></label>
      </div>
      <p class="section-label">색</p>
      <div class="color-row" role="listbox" aria-label="색">
        ${GLYPH_COLORS.map(
          (c) => `
          <button type="button" class="swatch ${(g.color ?? '#efe6d6') === c ? 'is-active' : ''}" data-color="${c}" style="--sw:${c}" title="${c}"></button>`,
        ).join('')}
      </div>
      <p class="section-label">모션</p>
      <div class="motion-row">
        ${MOTIONS.map(
          (m) => `
          <button type="button" class="chip ${(g.motion ?? 'sway') === m.id ? 'is-active' : ''}" data-motion="${m.id}">${m.label}</button>`,
        ).join('')}
      </div>
      <p class="micro">휠로 크기 · 드래그로 이동</p>
    `
  }

  private bindPanel() {
    window.removeEventListener('keydown', this.onKeyDown)
    this.root.querySelector('#cancel-place')?.addEventListener('click', () => this.cancelPlace())

    if (this.step === 'decorate') {
      this.root.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.motion) return
          if (this.pendingWord === btn.dataset.chip) {
            this.cancelPlace()
            return
          }
          if (btn.dataset.chip) this.beginPlace(btn.dataset.chip)
        })
      })
      this.root.querySelector('#add-custom')?.addEventListener('click', () => {
        const input = this.root.querySelector<HTMLInputElement>('#custom-word')
        if (!input) return
        this.beginPlace(input.value)
      })
      this.root.querySelector('#custom-word')?.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter') {
          this.beginPlace((e.target as HTMLInputElement).value)
        }
      })

      this.bindSelectionEditor()
      this.bindLab()

      this.bindSlider('sway', (v) => {
        this.sway = v
        this.tree?.setParams({ sway: v })
      })
      this.bindSlider('sparkle', (v) => {
        this.sparkle = v
        this.tree?.setParams({ sparkle: v })
      })

      const motion = this.root.querySelector<HTMLDetailsElement>('#motion-details')
      motion?.addEventListener('toggle', () => {
        this.motionOpen = motion.open
      })
      const lab = this.root.querySelector<HTMLDetailsElement>('#lab-details')
      lab?.addEventListener('toggle', () => {
        this.labOpen = lab.open
      })

      this.root.querySelector('#reset-tree')?.addEventListener('click', () => {
        if (!confirm('트리를 처음 상태로 되돌릴까요?')) return
        this.glyphs = seedBaseGlyphs()
        this.selectedId = null
        this.pendingWord = null
        this.experiments = { ...DEFAULT_EXPERIMENTS }
        this.render()
      })
      this.root.querySelector('#to-compose')?.addEventListener('click', () => {
        this.pendingWord = null
        this.selectedId = null
        this.step = 'compose'
        this.render()
      })

      window.addEventListener('keydown', this.onKeyDown)
    }

    if (this.step === 'compose') {
      this.root.querySelector('#to')?.addEventListener('input', (e) => {
        this.to = (e.target as HTMLInputElement).value
      })
      this.root.querySelector('#message')?.addEventListener('input', (e) => {
        this.message = (e.target as HTMLTextAreaElement).value
        const count = this.root.querySelector('#msg-count')
        if (count) count.textContent = `${this.message.length}/120`
      })
      this.root.querySelector('#from')?.addEventListener('input', (e) => {
        this.from = (e.target as HTMLInputElement).value
      })
      this.root.querySelector('#back-decorate')?.addEventListener('click', () => {
        this.step = 'decorate'
        this.render()
      })
      this.root.querySelector('#to-preview')?.addEventListener('click', () => {
        this.step = 'preview'
        this.render()
      })
    }

    if (this.step === 'preview') {
      this.root.querySelector('#back-compose')?.addEventListener('click', () => {
        this.step = 'compose'
        this.render()
      })
      this.root.querySelector('#copy-link')?.addEventListener('click', () => void this.copyLink())
    }

    if (this.step === 'receive') {
      this.root.querySelector('#make-own')?.addEventListener('click', () => {
        history.replaceState(null, '', window.location.pathname + window.location.search)
        this.glyphs = seedBaseGlyphs()
        this.to = ''
        this.message = ''
        this.from = ''
        this.selectedId = null
        this.pendingWord = null
        this.experiments = { ...DEFAULT_EXPERIMENTS }
        this.step = 'decorate'
        this.render()
      })
    }
  }

  private bindSelectionEditor() {
    const bindRemove = () => {
      this.root.querySelector('#remove-glyph')?.addEventListener('click', () => {
        if (!this.selectedId) return
        this.glyphs = this.glyphs.filter((g) => g.id !== this.selectedId)
        this.selectedId = null
        this.tree?.setGlyphs(this.glyphs)
        this.tree?.setSelected(null)
        this.syncSelectionUi()
      })
    }
    bindRemove()

    this.root.querySelector('#dup-glyph')?.addEventListener('click', () => {
      const g = this.glyphs.find((item) => item.id === this.selectedId)
      if (!g) return
      const copy: Glyph = {
        ...g,
        id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        x: Math.min(0.95, g.x + 0.04),
        y: Math.min(0.95, g.y + 0.03),
        phase: Math.random() * Math.PI * 2,
      }
      this.glyphs = [...this.glyphs, copy]
      this.selectedId = copy.id
      this.tree?.setGlyphs(this.glyphs)
      this.syncSelectionUi()
      this.toast('복제했어요')
    })

    this.root.querySelector('#g-size')?.addEventListener('input', (e) => {
      this.patchSelected({ size: Number((e.target as HTMLInputElement).value) / 100 })
    })
    this.root.querySelector('#g-rot')?.addEventListener('input', (e) => {
      this.patchSelected({ rot: Number((e.target as HTMLInputElement).value) })
    })
    this.root.querySelector('#g-alpha')?.addEventListener('input', (e) => {
      this.patchSelected({ alpha: Number((e.target as HTMLInputElement).value) / 100 })
    })
    this.root.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.patchSelected({ color: btn.dataset.color })
        this.syncSelectionUi()
      })
    })
    this.root.querySelectorAll<HTMLButtonElement>('[data-motion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.patchSelected({ motion: btn.dataset.motion as GlyphMotion })
        this.syncSelectionUi()
      })
    })
  }

  private bindLab() {
    const map: { id: string; key: keyof Experiments }[] = [
      { id: 'exp-free', key: 'freePlace' },
      { id: 'exp-silhouette', key: 'showSilhouette' },
      { id: 'exp-snow', key: 'snow' },
      { id: 'exp-trail', key: 'trail' },
    ]
    for (const { id, key } of map) {
      this.root.querySelector(`#${id}`)?.addEventListener('change', (e) => {
        this.experiments = {
          ...this.experiments,
          [key]: (e.target as HTMLInputElement).checked,
        }
        this.tree?.setExperiments(this.experiments)
        if (key === 'freePlace') {
          this.toast(
            this.experiments.freePlace
              ? '자유 배치 ON · 화면 어디에나 붙일 수 있어요'
              : '자유 배치 OFF · 트리 안으로 제한',
          )
        }
      })
    }

    this.root.querySelector('#spray-word')?.addEventListener('click', () => {
      const base = this.glyphs.find((g) => g.id === this.selectedId)
      const text = base?.text || this.pendingWord || '·'
      const extras: Glyph[] = []
      for (let i = 0; i < 8; i++) {
        extras.push(
          createGlyph(
            text,
            { x: 0.2 + Math.random() * 0.6, y: 0.12 + Math.random() * 0.7 },
            this.experiments.freePlace,
            this.viewRotation,
          ),
        )
      }
      this.glyphs = [...this.glyphs, ...extras]
      this.tree?.setGlyphs(this.glyphs)
      this.toast(`「${text}」 8개를 흩뿌렸어요`)
    })

    this.root.querySelector('#randomize-all')?.addEventListener('click', () => {
      const motions: GlyphMotion[] = ['sway', 'orbit', 'pulse', 'still']
      this.glyphs = this.glyphs.map((g) => ({
        ...g,
        motion: motions[Math.floor(Math.random() * motions.length)],
        color: GLYPH_COLORS[Math.floor(Math.random() * GLYPH_COLORS.length)],
        rot: (Math.random() - 0.5) * 40,
        size: 0.55 + Math.random() * 0.9,
      }))
      this.tree?.setGlyphs(this.glyphs)
      this.syncSelectionUi()
      this.toast('전체 모션·색을 랜덤으로 바꿨어요')
    })
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.pendingWord) {
      e.preventDefault()
      this.cancelPlace()
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedId && !this.pendingWord) {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      e.preventDefault()
      this.glyphs = this.glyphs.filter((g) => g.id !== this.selectedId)
      this.selectedId = null
      this.tree?.setGlyphs(this.glyphs)
      this.syncSelectionUi()
    }
  }

  private beginPlace(raw: string) {
    const text = raw.trim()
    if (!text) {
      this.toast('단어를 입력해 주세요')
      return
    }
    if (text.length > 12) {
      this.toast('12자 이하로 입력해 주세요')
      return
    }
    this.pendingWord = text
    this.selectedId = null
    this.render()
    this.toast(`「${text}」 위치를 골라 주세요`)
  }

  private cancelPlace() {
    this.pendingWord = null
    this.render()
  }

  private placePendingAt(x: number, y: number) {
    if (!this.pendingWord) return
    const glyph = createGlyph(
      this.pendingWord,
      { x, y },
      this.experiments.freePlace,
      this.viewRotation,
    )
    this.glyphs = [...this.glyphs, glyph]
    this.selectedId = glyph.id
    this.pendingWord = null
    this.render()
    this.toast(`「${faceLabel(this.viewRotation)}」에 붙였어요 · 돌려서 뒷면도 꾸며 보세요`)
  }

  private bindRotateControls() {
    const syncSlider = () => {
      const slider = this.root.querySelector<HTMLInputElement>('#rot-slider')
      const label = this.root.querySelector('#face-label')
      if (label) label.textContent = faceLabel(this.viewRotation)
      if (slider) {
        const deg =
          ((this.viewRotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI)
        slider.value = String(Math.round(deg))
      }
    }
    syncSlider()

    this.root.querySelector('#rot-left')?.addEventListener('click', () => {
      this.viewRotation = wrapAngle(this.viewRotation - Math.PI / 6)
      this.tree?.setViewRotation(this.viewRotation, true)
    })
    this.root.querySelector('#rot-right')?.addEventListener('click', () => {
      this.viewRotation = wrapAngle(this.viewRotation + Math.PI / 6)
      this.tree?.setViewRotation(this.viewRotation, true)
    })
    this.root.querySelector('#flip-back')?.addEventListener('click', () => {
      const onBack = Math.abs(wrapAngle(this.viewRotation)) > Math.PI * 0.75
      this.viewRotation = onBack ? 0 : Math.PI
      this.tree?.setViewRotation(this.viewRotation, true)
      this.toast(onBack ? '앞면으로 돌렸어요' : '뒷면으로 돌렸어요')
    })
    this.root.querySelector('#rot-slider')?.addEventListener('input', (e) => {
      const deg = Number((e.target as HTMLInputElement).value)
      this.viewRotation = wrapAngle((deg * Math.PI) / 180)
      this.tree?.setViewRotation(this.viewRotation, false)
      const label = this.root.querySelector('#face-label')
      if (label) label.textContent = faceLabel(this.viewRotation)
    })
  }

  private onViewRotate(r: number) {
    this.viewRotation = r
    const label = this.root.querySelector('#face-label')
    const slider = this.root.querySelector<HTMLInputElement>('#rot-slider')
    if (label) label.textContent = faceLabel(r)
    if (slider && document.activeElement !== slider) {
      const deg = ((r % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI)
      slider.value = String(Math.round(deg))
    }
  }

  private moveGlyph(id: string, x: number, y: number) {
    this.glyphs = this.glyphs.map((g) => (g.id === id ? { ...g, x, y } : g))
    this.tree?.setGlyphs(this.glyphs)
  }

  private nudgeGlyph(id: string, patch: Partial<Glyph>) {
    this.glyphs = this.glyphs.map((g) => {
      if (g.id !== id) return g
      const size = Math.min(2.2, Math.max(0.4, (patch.size ? g.size + patch.size : g.size) || g.size))
      return { ...g, ...patch, size: patch.size !== undefined ? size : g.size }
    })
    this.tree?.setGlyphs(this.glyphs)
    this.syncSelectionUi()
  }

  private patchSelected(patch: Partial<Glyph>) {
    if (!this.selectedId) return
    this.glyphs = this.glyphs.map((g) => (g.id === this.selectedId ? { ...g, ...patch } : g))
    this.tree?.setGlyphs(this.glyphs)
  }

  private syncSelectionUi() {
    const bar = this.root.querySelector('#selection-bar')
    const selected = this.glyphs.find((g) => g.id === this.selectedId)
    if (!bar) return
    if (!selected || this.pendingWord) {
      bar.classList.add('hidden')
      bar.innerHTML = ''
      return
    }
    bar.classList.remove('hidden')
    bar.innerHTML = this.selectionEditorHtml(selected)
    this.bindSelectionEditor()
    this.tree?.setSelected(this.selectedId)
  }

  private bindSlider(id: string, onChange: (v: number) => void) {
    this.root.querySelector(`#${id}`)?.addEventListener('input', (e) => {
      onChange(Number((e.target as HTMLInputElement).value) / 100)
    })
  }

  private async copyLink() {
    try {
      const encoded = await encodePayload(this.payload())
      const url = buildShareUrl(encoded)
      await navigator.clipboard.writeText(url)
      this.toast('카드 링크를 복사했어요')
    } catch {
      this.toast('복사에 실패했어요. 잠시 후 다시 시도해 주세요')
    }
  }

  private toast(text: string) {
    const el = this.root.querySelector<HTMLElement>('#toast')
    if (!el) return
    el.textContent = text
    el.classList.add('show')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200)
  }

  private escape(s: string) {
    return s
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  }

  private escapeAttr(s: string) {
    return this.escape(s).replaceAll("'", '&#39;')
  }
}
