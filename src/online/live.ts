import type { Connection, Signals } from './connection'
import { LIVE, type News } from './types'

export type Socket = Pick<WebSocket, 'send' | 'close' | 'addEventListener'>

interface Ends {
  /** Opens a socket that first gives everything newer than this state. */
  open(since: number): Socket
  since(): number
  onNews(news: News): void
  /** Nothing comes through this line, although the server answers: what is new has to be read another way. */
  onDeaf(): void
  onEnd(why: 'gone' | 'signed-out'): void
}

export interface Live {
  /** After it ended, or after the connection came back. */
  start(): void
  /** Until `start`. */
  stop(): void
  dispose(): void
}

/** In milliseconds. A line can be dead without anybody being told: it is asked from time to time, and has this long to answer. */
const [BEAT, PATIENCE] = [25_000, 5000]
const [FIRST, LONGEST] = [1000, 30_000]
/** Lines that ended without a word, one after the other, before they are taken for blocked. Some offices let none through. */
const MUTE = 2

/** Keeps a line open to the server, so that what is changed elsewhere appears here. */
export function createLive({ open, since, onNews, onDeaf, onEnd }: Ends, connection: Connection, signals: Signals): Live {
  let socket: Socket | null = null
  let pause = FIRST
  let again: ReturnType<typeof setTimeout> | undefined
  let silence: ReturnType<typeof setTimeout> | undefined
  let isStopped = false
  let mute = 0

  function connect() {
    clearTimeout(again)
    if (socket || isStopped || connection.state.get().isLost) return
    const own = open(since())
    socket = own
    own.addEventListener('open', () => { pause = FIRST })
    own.addEventListener('message', ({ data }) => {
      if (socket !== own) return
      clearTimeout(silence)
      mute = 0
      if (data !== LIVE.pong) onNews(JSON.parse(String(data)) as News)
    })
    own.addEventListener('close', ({ code }) => {
      if (socket !== own) return
      socket = null
      if (code === LIVE.gone) onEnd('gone')
      else if (code === LIVE.signedOut) onEnd('signed-out')
      else restart()
    })
  }

  /** Without this line, changes still go out and bring back what is new. Only the server itself tells whether it can be reached. */
  function restart() {
    mute++
    void connection.check().then(() => { if (mute >= MUTE && !isStopped && !connection.state.get().isLost && !signals.isHidden()) onDeaf() })
    clearTimeout(again)
    again = setTimeout(connect, pause)
    pause = Math.min(pause * 2, LONGEST)
  }

  function ask() {
    if (!socket || signals.isHidden()) return
    const own = socket
    try {
      own.send(LIVE.ping)
    } catch {
      // It is still opening.
      return
    }
    clearTimeout(silence)
    silence = setTimeout(() => {
      if (socket !== own) return
      socket = null
      own.close()
      restart()
    }, PATIENCE)
  }

  const beat = setInterval(ask, BEAT)
  const unlisten = signals.onChange(() => {
    if (socket) ask()
    else if (!signals.isHidden()) connect()
  })
  const offBack = connection.onBack(connect)
  connect()

  function stop() {
    isStopped = true
    clearTimeout(again)
    clearTimeout(silence)
    const own = socket
    socket = null
    own?.close()
  }

  return {
    start() {
      isStopped = false
      connect()
    },
    stop,
    dispose() {
      stop()
      clearInterval(beat)
      unlisten()
      offBack()
    },
  }
}
