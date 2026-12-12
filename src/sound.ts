// 効果音（決まり「効果音」）。レビューの場の上の帯の「音」を入にした時だけ、短い音が鳴る。初めは切。
// 音のファイルは使わず、Web Audio で作る（正弦波・三角波の、2〜3 音の、小さくやわらかい音。どれも 1 秒より短い）。BGM は作らない。
// 入・切は、端末（localStorage）が覚える。切の時は、AudioContext を作らない。
// 音を出せない端末（AudioContext が無い・作れない・動かせない）では、何も鳴らさず、例外も出さない。

const storageKey = 'pre-11:sound'

/** 鳴らす場面 */
export type SoundKind = 'put' | 'bang' | 'solved'

/** 音の並び: [高さ(Hz), 始まり(秒), 長さ(秒)]。最後の音が終わるまでが、1 秒より短い */
export const tunes: Record<SoundKind, { wave: OscillatorType; notes: [number, number, number][] }> = {
  // 気づきを置いた: 上がる 2 音
  put: { wave: 'sine', notes: [[523.25, 0, 0.14], [783.99, 0.1, 0.2]] },
  // 「たしかに」: 軽い 2 音
  bang: { wave: 'triangle', notes: [[659.25, 0, 0.1], [880, 0.08, 0.16]] },
  // 解決して窓が灯った: 上がる 3 音
  solved: { wave: 'sine', notes: [[523.25, 0, 0.16], [659.25, 0.14, 0.16], [1046.5, 0.28, 0.4]] },
}

/** 音の大きさ（小さめ） */
const VOLUME = 0.07

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }

function storage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null)
  } catch {
    return null
  }
}

// 端末に覚えさせられない時（localStorage が使えない）は、開いている間だけ、ここで覚える
let remembered: boolean | null = null

/** 端末が覚えている入・切（無い時は切） */
export function soundOn(): boolean {
  if (remembered !== null) return remembered
  try {
    return storage()?.getItem(storageKey) === 'on'
  } catch {
    return false
  }
}

let context: AudioContext | null = null
let failed = false

/** 音の出し元。切の時は、呼ばない（作らない）。作れない端末では null */
function audio(): AudioContext | null {
  if (context) return context
  if (failed || typeof window === 'undefined') return null
  try {
    const Context = window.AudioContext ?? (window as AudioWindow).webkitAudioContext
    if (typeof Context !== 'function') {
      failed = true
      return null
    }
    context = new Context()
    return context
  } catch {
    failed = true
    return null
  }
}

/** 入・切を替えて、端末に覚えさせる。入にする時（押した操作の中）に、音の出し元を用意する */
export function setSound(on: boolean): void {
  remembered = on
  try {
    storage()?.setItem(storageKey, on ? 'on' : 'off')
  } catch {
    // 覚えられなくても、この開いている間は、画面の側の状態で動く
  }
  if (on) void resume()
}

async function resume() {
  try {
    const one = audio()
    if (one && one.state !== 'running' && one.state !== 'closed') await one.resume()
  } catch {
    // 動かせない端末では、鳴らさない
  }
}

/** 入の時だけ、短い音を鳴らす。切の時と、鳴らせない時は、何もしない（例外も出さない） */
export function playSound(kind: SoundKind): void {
  if (!soundOn()) return
  try {
    const one = audio()
    if (!one) return
    if (one.state !== 'running' && one.state !== 'closed') void one.resume().catch(() => {})
    const tune = tunes[kind]
    const base = one.currentTime
    for (const [frequency, start, length] of tune.notes) {
      const oscillator = one.createOscillator()
      const gain = one.createGain()
      oscillator.type = tune.wave
      oscillator.frequency.value = frequency
      // 急に始めず、急に止めない（ゆっくり立ち上がって、消える。ぷちっという音を避ける）
      gain.gain.setValueAtTime(0.0001, base + start)
      gain.gain.linearRampToValueAtTime(VOLUME, base + start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, base + start + length)
      oscillator.connect(gain)
      gain.connect(one.destination)
      oscillator.start(base + start)
      oscillator.stop(base + start + length + 0.02)
    }
  } catch {
    // 鳴らせない端末では、黙っている
  }
}

/** 前に入にしていた時、最初の操作（押す・キー）で、音の出し元を用意する（操作の外では、端末が動かさないことがある）。切の時は、何もしない */
export function unlockSound(): void {
  if (!soundOn() || typeof document === 'undefined') return
  const open = () => {
    document.removeEventListener('pointerdown', open)
    document.removeEventListener('keydown', open)
    if (soundOn()) void resume()
  }
  document.addEventListener('pointerdown', open)
  document.addEventListener('keydown', open)
}

/** 試験用: 覚えている音の出し元を捨てる */
export function resetSoundForTest(): void {
  remembered = null
  context = null
  failed = false
}
