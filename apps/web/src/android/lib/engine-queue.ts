export type EnginePriority = 'high' | 'normal' | 'low'

const PRIORITY_RANK: Record<EnginePriority, number> = {
  high: 2,
  normal: 1,
  low: 0
}

type QueueEntry<T = any> = {
  key?: string
  fn: () => Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

/**
 * 串行优先级引擎队列：
 * - 隐藏 WebView 同一时间只跑 1 个任务，绝不打断在途任务；
 * - 等待队列按 high > normal > low 顺序出队，同优先级 FIFO；
 * - 单次任务抛错不影响后续任务继续执行。
 */
export function createEngineQueue() {
  const queues: Record<EnginePriority, QueueEntry[]> = {
    high: [],
    normal: [],
    low: []
  }
  let active = false
  let scheduled = false

  const nextEntry = (): QueueEntry | undefined =>
    queues.high.shift() || queues.normal.shift() || queues.low.shift()

  const drain = () => {
    scheduled = false
    if (active) return
    const entry = nextEntry()
    if (!entry) return
    active = true
    Promise.resolve()
      .then(() => entry.fn())
      .then(
        (value) => {
          active = false
          entry.resolve(value)
          schedule()
        },
        (error) => {
          active = false
          entry.reject(error)
          schedule()
        }
      )
  }

  const schedule = () => {
    if (active || scheduled) return
    scheduled = true
    queueMicrotask(drain)
  }

  return {
    enqueue<T>(fn: () => Promise<T>, priority: EnginePriority = 'normal', key?: string): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        queues[priority].push({ key, fn, resolve, reject })
        if (!scheduled) drain()
      })
    },
    promote(key: string, priority: EnginePriority): void {
      for (const current of ['normal', 'low'] as const) {
        if (PRIORITY_RANK[current] >= PRIORITY_RANK[priority]) continue
        const index = queues[current].findIndex((entry) => entry.key === key)
        if (index === -1) continue
        queues[priority].push(queues[current].splice(index, 1)[0])
        return
      }
    },
    isBusy(): boolean {
      return active
    },
    pendingCount(minPriority: EnginePriority = 'low'): number {
      const minRank = PRIORITY_RANK[minPriority]
      let total = 0
      for (const p of ['high', 'normal', 'low'] as const) {
        if (PRIORITY_RANK[p] >= minRank) total += queues[p].length
      }
      return total
    },
    hasPendingHigherThan(priority: EnginePriority): boolean {
      const rank = PRIORITY_RANK[priority]
      for (const p of ['high', 'normal', 'low'] as const) {
        if (PRIORITY_RANK[p] > rank && queues[p].length > 0) return true
      }
      return false
    }
  }
}

/** 判断 openInApp 是否应因忙碌窗口拒绝并发打开，避免顶掉正在进行的登录/认证浮层 */
export function canOpenInAppOverlay(state: { opening: boolean; authOverlayBusy: boolean }): boolean {
  return !state.opening && !state.authOverlayBusy
}

export type RetirementStep = 'reminders' | 'credentials' | 'cookies'
export type RetirementStepsMap = Partial<Record<RetirementStep, true>>

const RETIREMENT_COMPLETE_KEY = 'haust.storage.retirement.v1'
const RETIREMENT_STEPS_KEY = 'haust.storage.retirement.v1.steps'

/**
 * 分步幂等迁移执行器：
 * - 每步成功后立即持久化该步完成标记，部分失败时绝不提前标记整体完成；
 * - 下次重试仅补跑未成功的步骤，全部成功后才写入整体 complete 标记。
 */
export async function runRetirementSteps(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  steps: Array<[RetirementStep, () => Promise<void>]>
): Promise<boolean> {
  if (storage.getItem(RETIREMENT_COMPLETE_KEY) === 'complete') return true

  let markers: RetirementStepsMap = {}
  try {
    const raw = storage.getItem(RETIREMENT_STEPS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') markers = parsed as RetirementStepsMap
  } catch {}

  let allSucceeded = true
  for (const [step, run] of steps) {
    if (markers[step]) continue
    try {
      await run()
      markers[step] = true
      try {
        storage.setItem(RETIREMENT_STEPS_KEY, JSON.stringify(markers))
      } catch {}
    } catch {
      allSucceeded = false
    }
  }

  if (allSucceeded && steps.every(([step]) => markers[step])) {
    try {
      storage.setItem(RETIREMENT_COMPLETE_KEY, 'complete')
    } catch {}
    return true
  }
  return false
}
