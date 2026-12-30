import Foundation

// The Force Touch driver supplies contact frames independently of click events.
// All driver-owned memory is copied before the callback returns. Only touch
// position, ID and the two attack signals travel to the main thread.
struct PadSample: Sendable {
    let id: Int32
    let x, y, contact, pressure: Double

    // MultitouchSupport's 64-bit MTTouch ABI. See README for the field reference.
    // Return nil for incompatible frames so the AppKit path can take over.
    static func decode(_ data: UnsafeRawPointer?, count: Int) -> [PadSample]? {
        if count == 0 { return [] }
        guard let data, (1...16).contains(count) else { return nil }
        var result = [PadSample]()
        for i in 0..<count {
            let item = data.advanced(by: i * 96)
            func scalar(_ offset: Int) -> Double {
                Double(item.loadUnaligned(fromByteOffset: offset, as: Float.self))
            }
            let state = item.loadUnaligned(fromByteOffset: 20, as: Int32.self)
            guard (0...7).contains(state) else { return nil }
            guard state == 3 || state == 4 else { continue } // contact, never proximity
            let x = scalar(32), y = scalar(36)
            guard (-0.12...1.12).contains(x), (-0.12...1.12).contains(y) else { return nil }
            let contact = scalar(48), pressure = scalar(52)
            result.append(PadSample(
                id: item.loadUnaligned(fromByteOffset: 16, as: Int32.self),
                x: min(1, max(0, x)), y: min(1, max(0, 1-y)),
                contact: contact.isFinite ? max(0, contact) : 0,
                pressure: pressure.isFinite ? max(0, pressure) : 0))
        }
        return result
    }

    // Estimate a musical velocity, not weight. The force channel often starts
    // at zero. Contact growth is available earlier and differs between fingers.
    func strength(simultaneous: Bool) -> Double {
        let footprint = min(1, max(0, (contact - 0.22) / 0.96))
        let load = min(1, sqrt(pressure / 125))
        let weight = simultaneous ? 0.4 : 0.83
        let amount = max(footprint * 0.68, load * weight + footprint * (1 - weight))
        return 0.105 + amount * 0.895
    }
}

struct TapTracker {
    private struct Strike {
        let time: Double
        var strength, x, y: Double
    }
    private var strikes = [Int32: Strike]()

    // Fire on the first frame and raise the SAME voice during the onset. A
    // finger sliding or pressing later cannot switch pitch or strike again.
    mutating func update(_ samples: [PadSample], at time: Double) -> [[String: Any]] {
        var changes = [[String: Any]]()
        let current = Set(samples.map(\.id))
        for id in strikes.keys where !current.contains(id) {
            guard let tail = strikes.removeValue(forKey: id) else { continue }
            changes.append(["id": "p\(id)", "phase": "ended", "x": tail.x, "y": tail.y])
        }
        for sample in samples {
            let id = sample.id
            let strength = sample.strength(simultaneous: samples.count > 1)
            var hit = strikes[id] ?? Strike(time: time, strength: strength, x: sample.x, y: sample.y)
            let first = strikes[id] == nil
            let stronger = (0...0.032).contains(time - hit.time) && strength > hit.strength + 0.005
            let moved = abs(sample.x - hit.x) + abs(sample.y - hit.y) > 0.004
            guard first || stronger || moved else { continue }
            if stronger { hit.strength = strength }
            hit.x = sample.x
            hit.y = sample.y
            strikes[id] = hit
            changes.append(["id": "p\(id)", "phase": first ? "began" : "moved",
                            "x": sample.x, "y": sample.y, "force": hit.strength])
        }
        return changes
    }
}

private typealias FrameCallback = @convention(c) (UnsafeMutableRawPointer?, UnsafeRawPointer?, Int32, Double, Int32) -> Void
private typealias FrameSink = @MainActor @Sendable ([PadSample]?, Double) -> Void

// The C callback has no user data. Keep one receiver for the one focused
// instrument, and invalidate queued frames as soon as the player leaves it.
private final class FrameRelay: @unchecked Sendable {
    static let shared = FrameRelay()
    private let lock = NSLock()
    private var receive: FrameSink?
    private var generation: UInt64 = 0

    func bind(_ action: FrameSink?) {
        lock.lock()
        generation &+= 1
        receive = action
        lock.unlock()
    }

    func forward(_ data: UnsafeRawPointer?, _ count: Int, _ timestamp: Double) {
        lock.lock()
        let session = generation
        let armed = receive != nil
        lock.unlock()
        guard armed else { return }
        let samples = PadSample.decode(data, count: count)
        DispatchQueue.main.async { [self] in
            lock.lock()
            let action = generation == session ? receive : nil
            lock.unlock()
            action?(samples, timestamp)
        }
    }
}

private let handleFrame: FrameCallback = { _, data, count, timestamp, _ in
    FrameRelay.shared.forward(data, Int(count), timestamp)
}

// Resolve this optional macOS framework at runtime so an OS change or missing
// device does not keep Handpan from launching or receiving ordinary NSTouch taps.
@MainActor
final class ForcePad {
    private typealias Device = UnsafeMutableRawPointer
    private typealias Create = @convention(c) () -> Device?
    private typealias Register = @convention(c) (Device, FrameCallback) -> Void
    private typealias Start = @convention(c) (Device, Int32) -> Int32
    private typealias Stop = @convention(c) (Device) -> Int32
    private typealias Running = @convention(c) (Device) -> Bool
    private typealias Release = @convention(c) (Device) -> Void

    private static let library = dlopen(
        "/System/Library/PrivateFrameworks/MultitouchSupport.framework/MultitouchSupport",
        RTLD_NOW | RTLD_LOCAL)
    private var shutdown: (() -> Void)?
    var active: Bool { shutdown != nil }

    func start(onFrame: @escaping @MainActor @Sendable ([PadSample]?, Double) -> Void) -> Bool {
        guard !active, let library = Self.library else { return false }
        func function<T>(_ name: String, as type: T.Type) -> T? {
            guard let symbol = dlsym(library, name) else { return nil }
            return unsafeBitCast(symbol, to: T.self)
        }
        guard let create = function("MTDeviceCreateDefault", as: Create.self),
              let subscribe = function("MTRegisterContactFrameCallback", as: Register.self),
              let unsubscribe = function("MTUnregisterContactFrameCallback", as: Register.self),
              let start = function("MTDeviceStart", as: Start.self),
              let running = function("MTDeviceIsRunning", as: Running.self),
              let stop = function("MTDeviceStop", as: Stop.self),
              let release = function("MTDeviceRelease", as: Release.self),
              let device = create() else { return false }
        FrameRelay.shared.bind(onFrame)
        subscribe(device, handleFrame)
        shutdown = {
            FrameRelay.shared.bind(nil)
            unsubscribe(device, handleFrame)
            _ = stop(device)
            release(device)
        }
        _ = start(device, 0)
        if !running(device) { self.stop() }
        return active
    }

    func stop() {
        shutdown?()
        shutdown = nil
    }
}
