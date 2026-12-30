import Foundation

@MainActor
protocol PadSensor: AnyObject {
    func start(onFrame: @escaping @MainActor @Sendable ([PadSample]?, Double) -> Void) -> Bool
    func stop()
}
extension ForcePad: PadSensor {}

// The local instrument and the browser never own the device at the same time.
// A link lets the browser request one focused playing session at a time.
@MainActor
final class BrowserLink {
    private let socket = PadSocket()
    private let sensor: PadSensor
    private let focused: () -> Bool
    private var tracker = TapTracker()
    private var capturing = false
    private var deadline: Double = 0
    private var timer: Timer?
    var onError: ((String) -> Void)?
    var onClose: (() -> Void)?

    init(sensor: PadSensor, focused: @escaping () -> Bool) {
        self.sensor = sensor
        self.focused = focused
        socket.onCommand = { [weak self] in self?.handle($0) }
        socket.onDisconnect = { [weak self] in self?.release() }
        socket.onError = { [weak self] message in
            self?.close()
            self?.onError?(message)
        }
    }

    func open(_ ready: @escaping (URL) -> Void) throws {
        if timer != nil { close() }
        socket.onReady = { port, token in
            // Fragments stay in the browser. The page removes this immediately.
            ready(URL(string: "https://handpan.pumpit.app/#pad=\(port).\(token)")!)
        }
        try socket.start()
        deadline = ProcessInfo.processInfo.systemUptime + 900
        let watchdog = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.checkFocus() }
        }
        RunLoop.main.add(watchdog, forMode: .common)
        timer = watchdog
    }

    func close() {
        timer?.invalidate()
        timer = nil
        release()
        socket.stop()
        onClose?()
    }

    func checkFocus() {
        guard timer != nil else { return }
        let expired = ProcessInfo.processInfo.systemUptime >= deadline
        if capturing {
            if expired || !focused() {
                release()
                socket.send("stopped")
            }
        } else if expired {
            close()
        }
    }

    private func release() {
        guard capturing else { return }
        capturing = false
        sensor.stop()
        tracker = TapTracker()
        deadline = ProcessInfo.processInfo.systemUptime + 900
    }

    private func handle(_ command: String) {
        let now = ProcessInfo.processInfo.systemUptime
        switch command {
        case "start":
            guard !capturing, focused(), now < deadline else {
                release()
                socket.send("stopped")
                return
            }
            capturing = sensor.start { [weak self] samples, stamp in
                self?.accept(samples, at: stamp)
            }
            deadline = now + (capturing ? 2.5 : 900)
            socket.send(capturing ? "active" : "unavailable")
        case "ping":
            checkFocus()
            guard capturing else { return }
            deadline = now + 2.5
            socket.send("pong")
        case "stop":
            release()
            socket.send("stopped")
        default: break
        }
    }

    private func accept(_ samples: [PadSample]?, at stamp: Double) {
        guard capturing else { return }
        checkFocus()
        guard capturing else { return }
        guard let samples else {
            release()
            socket.send("unavailable")
            return
        }
        let changes = tracker.update(samples, at: stamp)
        if !changes.isEmpty, let data = try? JSONSerialization.data(withJSONObject: changes) {
            socket.send(String(decoding: data, as: UTF8.self))
        }
    }
}
