export type Contact = {
  id: string
  x: number
  y: number
  phase: 'began' | 'moved' | 'ended' | 'cancelled'
  force?: number
}

const website = location.origin === 'https://handpan.pumpit.app' && window.top === window

function contact(t: Contact) {
  const unit = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1
  return (
    t &&
    typeof t.id === 'string' &&
    unit(t.x) &&
    unit(t.y) &&
    ['began', 'moved', 'ended', 'cancelled'].includes(t.phase) &&
    (t.phase === 'ended' || t.phase === 'cancelled' || (t.force !== undefined && unit(t.force)))
  )
}

type Sink = {
  active: () => void
  contacts: (batch: Contact[]) => void
  released: (error?: string) => void
}

// The app supplies a loopback port and a short-lived pairing capability in
// the fragment. Never persist the capability or pass it in an HTTP request.
export function browserPad(sink: Sink) {
  if (!website || !location.hash.startsWith('#pad=')) return
  const match = /^#pad=(\d{5})\.([a-f0-9]{32})$/.exec(location.hash)
  history.replaceState(null, '', location.pathname + location.search)
  if (!match || Number(match[1]) < 49152 || Number(match[1]) > 65535) return

  const [, port, token] = match
  let current: WebSocket | undefined
  let state: 'idle' | 'connecting' | 'starting' | 'active' = 'idle'
  let timeout = 0,
    heartbeat = 0
  const retry =
    'Keep Handpan open on your Mac and allow local access in your browser. Press ⌘B in Handpan to open a fresh tab.'
  const focused = () => !document.hidden && document.hasFocus()

  function stop(error?: string) {
    const socket = current
    current = undefined
    state = 'idle'
    clearTimeout(timeout)
    clearInterval(heartbeat)
    if (socket?.readyState === WebSocket.OPEN) socket.send('stop')
    socket?.close()
    sink.released(error)
  }
  function deadline(ms: number) {
    clearTimeout(timeout)
    timeout = window.setTimeout(() => stop(retry), ms)
  }
  function start() {
    if (current) return
    if (!focused()) return stop()
    state = 'connecting'
    let socket: WebSocket
    try {
      socket = new WebSocket('ws://127.0.0.1:' + port + '/')
    } catch {
      stop(retry)
      return
    }
    current = socket
    // Give the user time to respond to Chrome's first local-access prompt.
    deadline(45000)
    socket.onopen = () => {
      if (current !== socket) return
      socket.send('pair ' + token)
      deadline(4000)
    }
    socket.onmessage = ({ data }) => {
      if (current !== socket) return
      if (!focused()) return stop()
      if (state === 'connecting' && data === 'paired') {
        state = 'starting'
        socket.send('start')
        return
      }
      if (data === 'unavailable')
        return stop('The trackpad sensor is unavailable. Try the Mac app directly or use glide mode.')
      if (data === 'stopped') return stop()
      if (state === 'starting' && data === 'active') {
        state = 'active'
        deadline(3500)
        heartbeat = window.setInterval(() => {
          if (!focused() || socket.readyState !== WebSocket.OPEN) return stop()
          socket.send('ping')
        }, 600)
        sink.active()
        return
      }
      if (state !== 'active') return stop(retry)
      if (data === 'pong') return deadline(3500)
      if (typeof data !== 'string' || data.length > 8192) return stop(retry)
      let batch
      try {
        batch = JSON.parse(data)
      } catch {
        return stop(retry)
      }
      if (!Array.isArray(batch) || batch.length > 32 || !batch.every(contact)) return stop(retry)
      sink.contacts(batch)
    }
    socket.onclose = socket.onerror = () => {
      if (current === socket) stop(retry)
    }
  }
  return {
    start,
    stop,
    get busy() {
      return state !== 'idle'
    },
    get armed() {
      return state === 'active' || state === 'starting'
    },
  }
}
