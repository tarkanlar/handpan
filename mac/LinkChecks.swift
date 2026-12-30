import Foundation

// Used only by scripts/check-link.mjs. Play synthetic frames through the real
// sensor-to-browser path without starting a driver or observing the user's pad.
@MainActor
final class SimulatedPad: PadSensor {
    var session = 0
    var active = false
    func start(onFrame: @escaping @MainActor @Sendable ([PadSample]?, Double) -> Void) -> Bool {
        precondition(!active)
        active = true
        session += 1
        let id = session
        let soft = PadSample(id: 1, x: 0.5, y: 0.5, contact: 0.25, pressure: 0)
        let top = PadSample(id: 2, x: 0.5, y: 0.08, contact: 0.95, pressure: 80)
        let firm = PadSample(id: 1, x: 0.5, y: 0.5, contact: 1, pressure: 110)
        for (delay, frame, stamp) in [(0.12, [soft, top], 0.0), (0.13, [firm], 0.01), (0.65, [], 0.53)] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [self] in
                if active && session == id { onFrame(frame, stamp) }
            }
        }
        return true
    }
    func stop() {
        precondition(active)
        active = false
        FileHandle.standardOutput.write(Data("released\n".utf8))
    }
}

@main
@MainActor
struct LinkChecks {
    static let link = BrowserLink(sensor: SimulatedPad(), focused: { true })
    static func main() throws {
        link.onError = { _ in exit(1) }
        try link.open { url in
            FileHandle.standardOutput.write(Data((url.absoluteString + "\n").utf8))
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 45) { exit(1) }
        RunLoop.main.run()
    }
}
