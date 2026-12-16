import { buildShareUrl, cardTokenFromLocation, decodePayload, encodePayload } from './encode'
import {
  buildCardImage,
  clipExtension,
  copyText,
  downloadBlob,
  nativeShare,
  recordCanvasClip,
  shareSupportLabel,
} from './share'
import { paintOrnament } from './ornaments'
import { createGlyph, faceLabel, seedBaseGlyphs, wrapAngle } from './treeLayout'
import { TreeView } from './treeView'
import type { CardPayload, Experiments, FoliageMode, Glyph, GlyphKind, GlyphMotion, Step } from './types'
import {
  DEFAULT_EXPERIMENTS,
  DEFAULT_GLYPH_FONT,
  FOLIAGE_GREEN,
  FOLIAGE_LIME,
  GLYPH_COLORS,
  GLYPH_FONTS,
  ORNAMENTS,
  defaultGlyphColor,
} from './types'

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
  private pendingKind: GlyphKind = 'text'
  private sway = 0.45
  private sparkle = 0.35
  private ornamentGlow = 0
  private letterOpen = false
  private motionOpen = false
  private labOpen = false
  private experiments: Experiments = { ...DEFAULT_EXPERIMENTS }
  private foliage: FoliageMode = 'green'
  private foliageColor = '#3d6fbf'
  private foliageMixA = FOLIAGE_GREEN
  private foliageMixB = FOLIAGE_LIME
  private viewRotation = 0
  private peeking = false
  private to = ''
  private message = ''
  private from = ''
  private allowRemix = true
  private tree: TreeView | null = null
  private toastTimer = 0
  private busy = false

  constructor(root: HTMLElement) {
    this.root = root
  }

  async start() {
    const payload = await decodePayload(cardTokenFromLocation())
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
      color: g.color ?? '#fffaf3',
      kind: g.kind ?? 'text',
      font: g.font,
      motion: g.motion ?? 'sway',
      alpha: g.alpha ?? 1,
    }))
    this.viewRotation = 0
    this.to = p.to
    this.message = p.message
    this.from = p.from
    this.sway = p.sway
    this.sparkle = p.sparkle
    this.ornamentGlow = p.ornamentGlow ?? 0
    this.experiments = { ...DEFAULT_EXPERIMENTS, ...p.experiments }
    this.foliage = p.foliage ?? 'green'
    this.foliageColor = p.foliageColor ?? '#3d6fbf'
    this.foliageMixA = p.foliageMixA ?? FOLIAGE_GREEN
    this.foliageMixB = p.foliageMixB ?? FOLIAGE_LIME
    this.allowRemix = Boolean(p.allowRemix)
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
      ornamentGlow: this.ornamentGlow,
      experiments: this.experiments,
      foliage: this.foliage,
      foliageColor: this.foliageColor,
      foliageMixA: this.foliageMixA,
      foliageMixB: this.foliageMixB,
      allowRemix: this.allowRemix,
    }
  }

  private render() {
    this.tree?.stop()
    this.tree = null

    const showMessageOverlay =
      this.step === 'receive' || this.step === 'preview' || this.step === 'compose'
    if (!showMessageOverlay) this.letterOpen = false
    const letterTo = this.to.trim()
      ? `To. ${this.to.trim()}`
      : this.step === 'compose'
        ? 'To. …'
        : ''
    const letterMsg =
      this.message.trim() ||
      (this.step === 'compose'
        ? '여기에 편지가 비칩니다.'
        : this.step === 'preview'
          ? '메시지를 적어 보세요.'
          : '따뜻한 연말 보내요.')
    const letterFrom = this.from.trim() ? `— ${this.from.trim()}` : ''
    const placeHint = this.experiments.freePlace
      ? '원하는 위치를 눌러 주세요 (화면 전체)'
      : '지금 보이는 면에 붙어요 · 트리 안쪽을 탭'

    this.root.classList.toggle('is-peek', this.peeking)
    this.root.innerHTML = `
      <header class="hud">
        <div class="hud-brand">
          <p class="quest-kicker">겨울 의뢰</p>
          <h1 class="brand">Letter Tree</h1>
        </div>
        ${this.step !== 'receive' ? this.progressHtml() : '<p class="step-hint">도착한 편지</p>'}
        <button type="button" class="peek" id="peek" aria-pressed="${this.peeking}">${
          this.peeking ? '의뢰로 돌아가기' : '나무만 보기'
        }</button>
      </header>
      <div class="stage-wrap">
        <div class="stage ${this.pendingWord ? 'is-placing' : ''}" id="stage">
          <canvas id="tree-canvas" aria-label="Letter Tree"></canvas>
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
          <button type="button" class="tree-letter ${showMessageOverlay ? '' : 'hidden'}" id="tree-letter" aria-haspopup="dialog" aria-label="편지 열기">
            <span class="tree-letter-flap" aria-hidden="true"></span>
            <span class="tree-letter-who" id="letter-who">${this.escape(this.to.trim() || '편지')}</span>
            <span class="tree-letter-seal" aria-hidden="true"></span>
          </button>
        </div>
      </div>
      <div class="panel">${this.panelHtml()}</div>
      <div class="letter-modal ${showMessageOverlay && this.letterOpen ? '' : 'hidden'}" id="letter-modal" role="dialog" aria-modal="true" aria-labelledby="letter-modal-title">
        <button type="button" class="letter-modal-backdrop" id="letter-backdrop" aria-label="편지 닫기"></button>
        <div class="letter-sheet">
          <p class="letter-kicker" id="letter-modal-title">편지</p>
          <button type="button" class="letter-close" id="letter-close">닫기</button>
          <p class="to" id="copy-to">${this.escape(letterTo)}</p>
          <p class="msg" id="copy-msg">${this.escape(letterMsg)}</p>
          <p class="from" id="copy-from">${this.escape(letterFrom)}</p>
        </div>
      </div>
      <div class="toast" id="toast" role="status"></div>
    `

    const canvas = this.root.querySelector<HTMLCanvasElement>('#tree-canvas')!
    this.tree = new TreeView(canvas)
    this.tree.setGlyphs(this.glyphs)
    this.tree.setParams({ sway: this.sway, sparkle: this.sparkle, glow: this.ornamentGlow })
    this.tree.setExperiments(this.experiments)
    this.tree.setFoliage(
      this.foliage,
      this.foliage === 'mix' ? this.foliageMixA : this.foliageColor,
      this.foliageMixB,
    )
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
    this.bindLetter()
    this.root.querySelector('#peek')?.addEventListener('click', () => {
      this.peeking = !this.peeking
      this.root.classList.toggle('is-peek', this.peeking)
      const btn = this.root.querySelector('#peek')
      if (btn) {
        btn.textContent = this.peeking ? '의뢰로 돌아가기' : '나무만 보기'
        btn.setAttribute('aria-pressed', String(this.peeking))
      }
    })

  }

  private progressHtml() {
    const steps: { id: Step; label: string }[] = [
      { id: 'decorate', label: '장식' },
      { id: 'compose', label: '편지' },
      { id: 'preview', label: '전달' },
    ]
    const idx = steps.findIndex((s) => s.id === this.step)
    return `
      <ol class="progress" aria-label="진행 단계">
        ${steps
          .map((s, i) => {
            const state = i < idx ? 'done' : i === idx ? 'current' : ''
            return `<li class="${state}"><i class="mark" aria-hidden="true"></i>${s.label}</li>`
          })
          .join('')}
      </ol>
    `
  }

  private syncTreeMode() {
    if (!this.tree) return
    if (this.step === 'decorate' && this.pendingWord) {
      this.tree.setMode('place', this.pendingWord, this.pendingKind)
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
          <p class="nameplate">장식</p>
          <div class="panel-body">
          <h2 class="panel-title">트리 꾸미기</h2>
          <p class="help">${
            this.pendingWord
              ? '지금 보이는 면에 붙습니다. 그만두려면 Esc.'
              : '글자나 장식을 고른 뒤 나무 안을 누르면 붙습니다. 빈 곳을 밀면 둘레를 따라 돌아갑니다.'
          }</p>
          <div class="selection-panel ${selected && !this.pendingWord ? '' : 'hidden'}" id="selection-bar">
            ${selected ? this.selectionEditorHtml(selected) : ''}
          </div>
          <p class="section-label">트리 색</p>
          <div class="chips tree-colors" role="list">
            ${(
              [
                ['green', '초록'],
                ['lime', '연두'],
                ['mix', '혼합'],
                ['custom', '다른 색'],
              ] as const
            )
              .map(
                ([id, label]) => `
              <button type="button" class="chip ${this.foliage === id ? 'is-active' : ''}" data-foliage="${id}">${label}</button>`,
              )
              .join('')}
          </div>
          <label class="color-custom tree-custom ${this.foliage === 'custom' ? '' : 'hidden'}">직접 <input type="color" id="tree-custom" value="${this.hexColor(this.foliageColor)}" /></label>
          <div class="tree-mix ${this.foliage === 'mix' ? '' : 'hidden'}">
            <label class="color-custom">색 1 <input type="color" id="tree-mix-a" value="${this.hexColor(this.foliageMixA)}" /></label>
            <label class="color-custom">색 2 <input type="color" id="tree-mix-b" value="${this.hexColor(this.foliageMixB)}" /></label>
          </div>
          <p class="section-label">글자</p>
          <div class="chips" role="list">
            ${PRESETS.map(
              (p) => `
              <button type="button" class="chip ${
                this.pendingKind === 'text' && this.pendingWord === p ? 'is-active' : ''
              }" data-chip="${p}" ${
                this.pendingWord && !(this.pendingKind === 'text' && this.pendingWord === p) ? 'disabled' : ''
              }>${p}</button>`,
            ).join('')}
          </div>
          <div class="row">
            <input id="custom-word" maxlength="12" placeholder="직접 입력 (이름, 애칭…)" ${
              this.pendingWord ? 'disabled' : ''
            } />
            <button type="button" class="btn primary" id="add-custom" ${
              this.pendingWord ? 'disabled' : ''
            }>붙이기</button>
          </div>
          <p class="section-label">장식</p>
          <div class="chips chips-ornament" role="list">
            ${ORNAMENTS.map(
              (o) => `
              <button type="button" class="ornament-pick ${this.pendingKind === o.kind ? 'is-active' : ''}" data-item="${o.kind}" title="${o.label}" aria-label="${o.label}" ${
                this.pendingWord && this.pendingKind !== o.kind ? 'disabled' : ''
              }><canvas class="ornament-icon" data-kind="${o.kind}" width="96" height="96"></canvas></button>`,
            ).join('')}
          </div>
          <div class="sliders ornament-glow">
            <label class="slider-row">불빛 <input type="range" id="ornament-glow" min="0" max="100" value="${Math.round(this.ornamentGlow * 100)}" /></label>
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
          </div>
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="reset-tree">초기화</button>
            <button type="button" class="btn primary" id="to-compose">다음 · 편지</button>
          </div>
        </div>
      `
    }

    if (this.step === 'compose') {
      return `
        <div class="panel-card compose">
          <p class="nameplate">편지</p>
          <div class="panel-body">
          <h2 class="panel-title">전할 말</h2>
          <p class="help">왼쪽 위에 편지가 놓입니다. 누르면 적은 말을 열어 볼 수 있어요.</p>
          <label for="to">받는 이</label>
          <input id="to" maxlength="24" value="${this.escapeAttr(this.to)}" placeholder="이름" />
          <label for="message">한두 문장 <span class="count" id="msg-count">${this.message.length}/120</span></label>
          <textarea id="message" maxlength="120" placeholder="전하고 싶은 말">${this.escape(this.message)}</textarea>
          <label for="from">보내는 이</label>
          <input id="from" maxlength="24" value="${this.escapeAttr(this.from)}" placeholder="서명" />
          </div>
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="back-decorate">이전</button>
            <button type="button" class="btn primary" id="to-preview">다음 · 확인</button>
          </div>
        </div>
      `
    }

    if (this.step === 'preview') {
      const support = shareSupportLabel()
      return `
        <div class="panel-card">
          <p class="nameplate">전달</p>
          <div class="panel-body">
          <h2 class="panel-title">이 모습으로 전하기</h2>
          <p class="help">휴대폰의 공유하기는 카드 사진을 보냅니다. 링크 복사는 상대가 나무를 돌려 보는 주소입니다.</p>
          <label class="toggle remix-opt">
            <input type="checkbox" id="allow-remix" ${this.allowRemix ? 'checked' : ''} ${this.busy ? 'disabled' : ''} />
            이 트리로 이어 꾸미기 허용
          </label>
          <p class="help remix-hint">켜 두면 받는 사람이 이 장식을 이어받아 새 카드를 만들 수 있어요.</p>
          <div class="share-stack">
            ${
              support.native
                ? `<button type="button" class="btn primary" id="native-share" ${this.busy ? 'disabled' : ''}>공유하기</button>`
                : ''
            }
            <div class="actions share-row">
              <button type="button" class="btn ${support.native ? 'ghost' : 'primary'}" id="copy-link" ${
                this.busy ? 'disabled' : ''
              }>링크 복사</button>
              <button type="button" class="btn ghost" id="save-image" ${this.busy ? 'disabled' : ''}>이미지 저장</button>
            </div>
            ${
              support.record
                ? `<button type="button" class="btn ghost share-secondary" id="save-clip" ${
                    this.busy ? 'disabled' : ''
                  }>짧은 영상 저장</button>`
                : ''
            }
          </div>
          </div>
          <div class="actions sticky-end">
            <button type="button" class="btn ghost" id="back-compose" ${this.busy ? 'disabled' : ''}>수정</button>
          </div>
        </div>
      `
    }

    const support = shareSupportLabel()
    return `
      <div class="panel-card">
        <p class="nameplate">도착</p>
        <div class="panel-body">
        <h2 class="panel-title">당신을 위한 나무</h2>
        <p class="help">돌려 보며 앞면과 뒷면을 확인해 보세요. 왼쪽 위 편지를 누르면 열어 볼 수 있어요. 카드 사진이나 짧은 영상으로도 저장할 수 있어요.</p>
        <div class="share-stack">
          <button type="button" class="btn primary" id="save-image" ${this.busy ? 'disabled' : ''}>이미지 저장</button>
          ${
            support.record
              ? `<button type="button" class="btn ghost share-secondary" id="save-clip" ${
                  this.busy ? 'disabled' : ''
                }>짧은 영상 저장</button>`
              : ''
          }
        </div>
        </div>
        <div class="actions sticky-end receive-actions">
          <button type="button" class="btn ghost" id="make-own" ${this.busy ? 'disabled' : ''}>나도 만들기</button>
          ${
            this.allowRemix
              ? `<button type="button" class="btn ghost" id="fork-tree" ${this.busy ? 'disabled' : ''}>이 트리 기반으로 새로 만들기</button>`
              : ''
          }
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
        <label class="slider-row">크기 <input type="range" id="g-size" min="20" max="220" value="${Math.round(g.size * 100)}" /></label>
        ${
          (g.kind ?? 'text') === 'text'
            ? `<label class="slider-row">두께 <input type="range" id="g-weight" min="0" max="100" value="${Math.round((g.weight ?? 0.18) * 100)}" /></label>`
            : ''
        }
        <label class="slider-row">회전 <input type="range" id="g-rot" min="-180" max="180" value="${Math.round(g.rot)}" /></label>
        <label class="slider-row">투명 <input type="range" id="g-alpha" min="20" max="100" value="${Math.round((g.alpha ?? 1) * 100)}" /></label>
      </div>
      ${
        (g.kind ?? 'text') === 'text'
          ? `<p class="section-label">글씨</p>
      <div class="font-row">
        ${GLYPH_FONTS.map(
          (f) => `
          <button type="button" class="chip ${(g.font || DEFAULT_GLYPH_FONT) === f.family ? 'is-active' : ''}" data-font="${f.family}" style="font-family:'${f.family}',sans-serif">${f.label}</button>`,
        ).join('')}
      </div>`
          : ''
      }
      <p class="section-label">색</p>
      <div class="color-row" role="listbox" aria-label="색">
        ${GLYPH_COLORS.map(
          (c) => `
          <button type="button" class="swatch ${(g.color ?? '').toLowerCase() === c ? 'is-active' : ''}" data-color="${c}" style="--sw:${c}" title="${c}"></button>`,
        ).join('')}
        <label class="color-custom">직접 <input type="color" id="g-color" value="${this.hexColor(g.color)}" /></label>
      </div>
      <p class="section-label">모션</p>
      <div class="motion-row">
        ${MOTIONS.map(
          (m) => `
          <button type="button" class="chip ${(g.motion ?? 'sway') === m.id ? 'is-active' : ''}" data-motion="${m.id}">${m.label}</button>`,
        ).join('')}
      </div>
      <p class="micro">휠로 크기 · 드래그로 이동 · 슬라이더로 한 바퀴 회전</p>
    `
  }

  private bindPanel() {
    window.removeEventListener('keydown', this.onKeyDown)
    window.addEventListener('keydown', this.onKeyDown)
    this.root.querySelector('#cancel-place')?.addEventListener('click', () => this.cancelPlace())

    if (this.step === 'decorate') {
      this.root.querySelectorAll<HTMLButtonElement>('[data-foliage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.foliage as FoliageMode
          this.foliage = mode
          this.tree?.setFoliage(mode, mode === 'mix' ? this.foliageMixA : this.foliageColor, this.foliageMixB)
          this.root.querySelectorAll<HTMLButtonElement>('[data-foliage]').forEach((el) => {
            el.classList.toggle('is-active', el.dataset.foliage === mode)
          })
          this.root.querySelector('.tree-custom')?.classList.toggle('hidden', mode !== 'custom')
          this.root.querySelector('.tree-mix')?.classList.toggle('hidden', mode !== 'mix')
        })
      })
      const paintMix = () => {
        this.foliage = 'mix'
        this.tree?.setFoliage('mix', this.foliageMixA, this.foliageMixB)
        this.root.querySelectorAll<HTMLButtonElement>('[data-foliage]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.foliage === 'mix')
        })
        this.root.querySelector('.tree-custom')?.classList.add('hidden')
        this.root.querySelector('.tree-mix')?.classList.remove('hidden')
      }
      this.root.querySelector('#tree-mix-a')?.addEventListener('input', (e) => {
        this.foliageMixA = (e.target as HTMLInputElement).value
        paintMix()
      })
      this.root.querySelector('#tree-mix-b')?.addEventListener('input', (e) => {
        this.foliageMixB = (e.target as HTMLInputElement).value
        paintMix()
      })
      this.root.querySelector('#tree-custom')?.addEventListener('input', (e) => {
        this.foliageColor = (e.target as HTMLInputElement).value
        this.foliage = 'custom'
        this.tree?.setFoliage('custom', this.foliageColor)
        this.root.querySelectorAll<HTMLButtonElement>('[data-foliage]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.foliage === 'custom')
        })
        this.root.querySelector('.tree-custom')?.classList.remove('hidden')
      })
      this.root.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.motion) return
          if (this.pendingKind === 'text' && this.pendingWord === btn.dataset.chip) {
            this.cancelPlace()
            return
          }
          if (btn.dataset.chip) this.beginPlace(btn.dataset.chip, 'text')
        })
      })
      this.paintOrnamentIcons()
      this.root.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.dataset.item as GlyphKind
          const label = ORNAMENTS.find((o) => o.kind === kind)?.label || kind
          if (this.pendingKind === kind) {
            this.cancelPlace()
            return
          }
          this.beginPlace(label, kind)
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
      this.bindSlider('ornament-glow', (v) => {
        this.ornamentGlow = v
        this.tree?.setParams({ glow: v })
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
        this.pendingKind = 'text'
        this.experiments = { ...DEFAULT_EXPERIMENTS }
        this.foliage = 'green'
        this.foliageColor = '#3d6fbf'
        this.foliageMixA = FOLIAGE_GREEN
        this.foliageMixB = FOLIAGE_LIME
        this.ornamentGlow = 0
        this.render()
      })
      this.root.querySelector('#to-compose')?.addEventListener('click', () => {
        this.pendingWord = null
        this.pendingKind = 'text'
        this.selectedId = null
        this.step = 'compose'
        this.render()
      })

    }

    if (this.step === 'compose') {
      this.root.querySelector('#to')?.addEventListener('input', (e) => {
        this.to = (e.target as HTMLInputElement).value
        this.syncLetterPreview()
      })
      this.root.querySelector('#message')?.addEventListener('input', (e) => {
        this.message = (e.target as HTMLTextAreaElement).value
        const count = this.root.querySelector('#msg-count')
        if (count) count.textContent = `${this.message.length}/120`
        this.syncLetterPreview()
      })
      this.root.querySelector('#from')?.addEventListener('input', (e) => {
        this.from = (e.target as HTMLInputElement).value
        this.syncLetterPreview()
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
        if (this.busy) return
        this.step = 'compose'
        this.render()
      })
      this.root.querySelector('#allow-remix')?.addEventListener('change', (e) => {
        this.allowRemix = (e.target as HTMLInputElement).checked
      })
      this.root.querySelector('#native-share')?.addEventListener('click', () => void this.shareNative())
      this.root.querySelector('#copy-link')?.addEventListener('click', () => void this.copyLink())
      this.root.querySelector('#save-image')?.addEventListener('click', () => void this.saveImage())
      this.root.querySelector('#save-clip')?.addEventListener('click', () => void this.saveClip())
    }

    if (this.step === 'receive') {
      this.root.querySelector('#save-image')?.addEventListener('click', () => void this.saveImage())
      this.root.querySelector('#save-clip')?.addEventListener('click', () => void this.saveClip())
      this.root.querySelector('#make-own')?.addEventListener('click', () => {
        if (this.busy) return
        this.beginFreshCard()
      })
      this.root.querySelector('#fork-tree')?.addEventListener('click', () => {
        if (this.busy) return
        this.beginFromReceivedTree()
      })
    }
  }

  /** Drop the share token so refresh does not reopen the received card. */
  private clearShareTokenFromUrl() {
    const next = new URL(window.location.href)
    next.hash = ''
    next.searchParams.delete('c')
    history.replaceState(null, '', next.pathname + next.search)
  }

  private resetEditorChrome() {
    this.selectedId = null
    this.pendingWord = null
    this.pendingKind = 'text'
  }

  private beginFreshCard() {
    this.clearShareTokenFromUrl()
    this.glyphs = seedBaseGlyphs()
    this.to = ''
    this.message = ''
    this.from = ''
    this.allowRemix = true
    this.resetEditorChrome()
    this.experiments = { ...DEFAULT_EXPERIMENTS }
    this.foliage = 'green'
    this.foliageColor = '#3d6fbf'
    this.foliageMixA = FOLIAGE_GREEN
    this.foliageMixB = FOLIAGE_LIME
    this.ornamentGlow = 0
    this.step = 'decorate'
    this.render()
  }

  /** Keep the received tree look; clear the letter so the next person writes their own. */
  private beginFromReceivedTree() {
    if (!this.allowRemix) return
    this.clearShareTokenFromUrl()
    this.to = ''
    this.message = ''
    this.from = ''
    this.allowRemix = true
    this.resetEditorChrome()
    this.step = 'decorate'
    this.render()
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
    this.root.querySelector('#g-weight')?.addEventListener('input', (e) => {
      this.patchSelected({ weight: Number((e.target as HTMLInputElement).value) / 100 })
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
    this.root.querySelectorAll<HTMLButtonElement>('[data-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.patchSelected({ font: btn.dataset.font })
        this.syncSelectionUi()
      })
    })
    this.root.querySelector('#g-color')?.addEventListener('input', (e) => {
      this.patchSelected({ color: (e.target as HTMLInputElement).value })
      this.root.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.color === (e.target as HTMLInputElement).value)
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
            base?.kind ?? 'text',
          ),
        )
      }
      this.glyphs = [...this.glyphs, ...extras]
      this.tree?.setGlyphs(this.glyphs)
      this.toast(`「${text}」 8개를 흩뿌렸어요`)
    })

    this.root.querySelector('#randomize-all')?.addEventListener('click', () => {
      const motions: GlyphMotion[] = ['sway', 'orbit', 'pulse', 'still']
      this.glyphs = this.glyphs.map((g) => {
        const ornament = (g.kind ?? 'text') !== 'text'
        return {
          ...g,
          motion: motions[Math.floor(Math.random() * motions.length)],
          color: GLYPH_COLORS[Math.floor(Math.random() * GLYPH_COLORS.length)],
          rot: (Math.random() - 0.5) * 40,
          size: ornament ? 0.62 + Math.random() * 0.18 : 0.55 + Math.random() * 0.9,
        }
      })
      this.tree?.setGlyphs(this.glyphs)
      this.syncSelectionUi()
      this.toast('전체 모션·색을 랜덤으로 바꿨어요')
    })
  }

  private bindLetter() {
    this.root.querySelector('#tree-letter')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.openLetter()
    })
    this.root.querySelector('#letter-close')?.addEventListener('click', () => this.closeLetter())
    this.root.querySelector('#letter-backdrop')?.addEventListener('click', () => this.closeLetter())
  }

  private openLetter() {
    this.letterOpen = true
    this.root.querySelector('#letter-modal')?.classList.remove('hidden')
    this.root.querySelector<HTMLButtonElement>('#letter-close')?.focus()
  }

  private closeLetter() {
    this.letterOpen = false
    this.root.querySelector('#letter-modal')?.classList.add('hidden')
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.letterOpen) {
      e.preventDefault()
      this.closeLetter()
      return
    }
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

  private beginPlace(raw: string, kind: GlyphKind = 'text') {
    const text = raw.trim()
    if (!text) {
      this.toast('단어를 입력해 주세요')
      return
    }
    if (text.length > 12) {
      this.toast('12자 이하로 입력해 주세요')
      return
    }
    this.pendingKind = kind
    this.pendingWord = text
    this.selectedId = null
    this.render()
    this.toast(`「${text}」 위치를 골라 주세요`)
  }

  private cancelPlace() {
    this.pendingWord = null
    this.pendingKind = 'text'
    this.render()
  }

  private placePendingAt(x: number, y: number) {
    if (!this.pendingWord) return
    const glyph = createGlyph(
      this.pendingWord,
      { x, y },
      this.experiments.freePlace,
      this.viewRotation,
      this.pendingKind,
    )
    this.glyphs = [...this.glyphs, glyph]
    this.selectedId = glyph.id
    this.pendingWord = null
    this.pendingKind = 'text'
    this.render()
    this.toast(`「${faceLabel(this.viewRotation)}」에 붙였어요 · 색과 회전을 바꿀 수 있어요`)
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
    this.glyphs = this.glyphs.map((g) =>
      g.id === id ? { ...g, x, y, angle: this.viewRotation } : g,
    )
    this.tree?.setGlyphs(this.glyphs)
  }

  private nudgeGlyph(id: string, patch: Partial<Glyph>) {
    this.glyphs = this.glyphs.map((g) => {
      if (g.id !== id) return g
      const size = Math.min(2.2, Math.max(0.2, g.size + (patch.size ?? 0)))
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

  private syncLetterPreview() {
    const to = this.root.querySelector('#copy-to')
    const msg = this.root.querySelector('#copy-msg')
    const from = this.root.querySelector('#copy-from')
    const who = this.root.querySelector('#letter-who')
    if (to) to.textContent = this.to.trim() ? `To. ${this.to.trim()}` : 'To. …'
    if (msg) msg.textContent = this.message.trim() || '여기에 편지가 비칩니다.'
    if (from) from.textContent = this.from.trim() ? `— ${this.from.trim()}` : ''
    if (who) who.textContent = this.to.trim() || '편지'
  }

  private bindSlider(id: string, onChange: (v: number) => void) {
    this.root.querySelector(`#${id}`)?.addEventListener('input', (e) => {
      onChange(Number((e.target as HTMLInputElement).value) / 100)
    })
  }

  private async ensureShareUrl() {
    const encoded = await encodePayload(this.payload())
    return buildShareUrl(encoded)
  }

  private setBusy(busy: boolean) {
    this.busy = busy
    this.root
      .querySelectorAll<HTMLButtonElement>(
        '#native-share, #copy-link, #save-image, #save-clip, #back-compose, #make-own, #fork-tree',
      )
      .forEach((btn) => {
        btn.disabled = busy
      })
    const remix = this.root.querySelector<HTMLInputElement>('#allow-remix')
    if (remix) remix.disabled = busy
  }

  private shareText(url: string) {
    const who = this.to.trim() ? `${this.to.trim()}에게` : '당신에게'
    return `Letter Tree — ${who} 전하는 카드예요.\n${url}`
  }

  private async copyLink() {
    if (this.busy) return
    this.setBusy(true)
    try {
      const url = await this.ensureShareUrl()
      await copyText(url)
      this.toast('카드 링크를 복사했어요')
    } catch {
      this.toast('복사에 실패했어요. 잠시 후 다시 시도해 주세요')
    } finally {
      this.setBusy(false)
    }
  }

  private async shareNative() {
    if (this.busy) return
    this.setBusy(true)
    try {
      const url = await this.ensureShareUrl()
      let file: File | undefined
      if (this.tree) {
        try {
          const frame = await this.tree.snapshotPng()
          const card = await buildCardImage({
            treeFrame: frame,
            to: this.to,
            message: this.message,
            from: this.from,
          })
          file = new File([card], 'letter-tree-card.png', { type: 'image/png' })
        } catch {
          file = undefined
        }
      }

      const result = await nativeShare({
        title: 'Letter Tree',
        text: this.shareText(url),
        url,
        file,
      })
      if (result === 'shared') this.toast('공유했어요')
      else if (result === 'unavailable') {
        await copyText(url)
        this.toast('이 기기에서는 공유 시트를 쓸 수 없어 링크를 복사했어요')
      }
    } catch {
      try {
        const url = await this.ensureShareUrl()
        await copyText(url)
        this.toast('공유에 실패해 링크를 복사했어요')
      } catch {
        this.toast('공유에 실패했어요')
      }
    } finally {
      this.setBusy(false)
    }
  }

  private async saveImage() {
    if (this.busy || !this.tree) return
    this.setBusy(true)
    this.toast('카드 이미지를 만들고 있어요…')
    try {
      const frame = await this.tree.snapshotPng()
      const card = await buildCardImage({
        treeFrame: frame,
        to: this.to,
        message: this.message,
        from: this.from,
      })
      downloadBlob(card, 'letter-tree-card.png')
      this.toast('이미지를 저장했어요')
    } catch {
      this.toast('이미지 저장에 실패했어요')
    } finally {
      this.setBusy(false)
    }
  }

  private async saveClip() {
    if (this.busy || !this.tree) return
    this.setBusy(true)
    this.toast('약 3초 영상을 담고 있어요…')
    try {
      const blob = await recordCanvasClip(this.tree.getCanvas(), 2800)
      downloadBlob(blob, `letter-tree-card.${clipExtension(blob)}`)
      this.toast('짧은 영상을 저장했어요')
    } catch {
      this.toast('이 브라우저에서는 영상 저장을 지원하지 않아요')
    } finally {
      this.setBusy(false)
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

  private paintOrnamentIcons() {
    this.root.querySelectorAll<HTMLCanvasElement>('.ornament-icon').forEach((canvas) => {
      const kind = canvas.dataset.kind as GlyphKind
      const ctx = canvas.getContext('2d')
      if (!ctx || !kind) return
      const px = canvas.width
      ctx.clearRect(0, 0, px, px)
      ctx.save()
      ctx.translate(px / 2, px * 0.56)
      paintOrnament(ctx, kind, px * 0.2, defaultGlyphColor(kind, ''), 0.6, 0.4)
      ctx.restore()
    })
  }

  private hexColor(c?: string) {
    return c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#fffaf3'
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
