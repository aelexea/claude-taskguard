// TaskGuard's state contract. Self-contained by rule: these shapes mirror src/core.ts (Req, Task).

export type TgTaskStatus = 'open' | 'done' | 'ask' | 'block' | 'drop' | 'wait'
export type TgReqStatus = 'new' | 'checked' | 'none'
export type TgTask = { id: string; req: string; text: string; status: TgTaskStatus; note: string; on?: string }
export type TgReq = { id: string; text: string; status: TgReqStatus; note: string; ts?: string }
export type TgSnap = { requests: TgReq[]; tasks: TgTask[] }

declare module 'claude-code' {
  interface PluginState {
    taskguard: {
      /** The current session's registry, as the interface draws it. */
      snap: TgSnap | null
      /** Ids of finished requests the person expanded in the pane. */
      expanded: string[]
      /** True while the Python hooks of 0.x still run from settings.json. */
      legacy: boolean
    }
  }
}
