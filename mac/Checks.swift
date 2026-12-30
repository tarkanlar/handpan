import AppKit
import WebKit

// Run with bash mac/check.sh. No window is shown and the mouse stays connected.
@main
@MainActor
struct Checks {
    static func waitFor(_ expression: String, in web: WKWebView) async throws {
        for _ in 0..<150 {
            try await Task.sleep(nanoseconds: 50_000_000)
            let ready = try? await web.evaluateJavaScript(expression)
            if ready as? Bool == true { return }
        }
        print("WebKit timed out waiting for \(expression)")
        exit(1)
    }

    static func checkStudio(page: URL) async throws {
        let window = HandpanWindow(page: page)
        defer { window.close() }
        let views = window.contentView!.subviews
        let web = views.compactMap { $0 as? WKWebView }.first!
        let pad = views.compactMap { $0 as? TrackpadView }.first!
        try await waitFor("""
            document.querySelectorAll('#studio .note').length === 9 &&
            !!document.querySelector('#trackpad') &&
            !document.querySelector('#get-mac, #pad-options') &&
            !!document.querySelector('a[href="https://pumpit.app/"]') &&
            typeof window.handpanNativeMode === 'function' && typeof window.handpanTouches === 'function'
            """, in: web)
        // Only the local playing controls belong in the page's JavaScript world.
        let standalone = try await web.evaluateJavaScript("""
            (() => {
                const handlers = window.webkit.messageHandlers
                const callbacks = Object.getOwnPropertyNames(window).filter(key => key.startsWith('handpan'))
                return location.protocol === 'file:' &&
                    typeof handlers.trackpad.postMessage === 'function' &&
                    typeof handlers.fullscreen.postMessage === 'function' &&
                    !handlers.openPumpit && !handlers.openBrowser && !handlers.link && !handlers.connect &&
                    callbacks.sort().join(',') === 'handpanNativeFullscreen,handpanNativeMode,handpanTouches'
            })()
            """)
        precondition(standalone as? Bool == true, "Unexpected interface exposed to the local page")

        // Exercise the page's mode callback directly. Never capture the user's
        // pointer. Keep the synthetic notes off the physical speakers, too.
        _ = try await web.evaluateJavaScript("""
            const connect = AudioNode.prototype.connect
            AudioNode.prototype.connect = function(target, ...args) {
                if (target instanceof AudioDestinationNode) return target
                return connect.call(this, target, ...args)
            }
            window.handpanNativeMode(true, true)
            true
            """)
        try await waitFor("document.querySelectorAll('#studio .note[data-hit]').length === 0", in: web)
        var tracker = TapTracker()
        let center = PadSample(id: 1, x: 0.5, y: 0.5, contact: 0.25, pressure: 0)
        let top = PadSample(id: 2, x: 0.5, y: 0.15, contact: 0.95, pressure: 80)
        pad.onContacts?(tracker.update([center, top], at: 1))
        try await waitFor("""
            document.querySelectorAll('#studio .note[data-hit]').length === 2 &&
            +document.querySelectorAll('.note')[0].dataset.velocity < 0.25 &&
            +document.querySelectorAll('.note')[1].dataset.velocity > 0.6
            """, in: web)
        let strong = PadSample(id: 1, x: 0.5, y: 0.5, contact: 1.0, pressure: 105)
        pad.onContacts?(tracker.update([strong], at: 1.009))
        try await waitFor("""
            +document.querySelector('.note').dataset.velocity > 0.8 &&
            +document.querySelector('.note').dataset.hit === 1 &&
            document.querySelector('#tap-value').textContent.startsWith('D3') &&
            document.querySelectorAll('.map i').length === 1
            """, in: web)
        pad.onContacts?(tracker.update([], at: 1.030))
        pad.onContacts?(tracker.update([center], at: 1.051))
        try await waitFor("""
            +document.querySelector('.note').dataset.velocity < 0.25 &&
            +document.querySelector('.note').dataset.hit === 2
            """, in: web)
        precondition(pad.isHidden && !window.isVisible)
        print("Handpan loaded nine notes and marked two simultaneous trackpad hits in WebKit.")
    }

    static func checkTaps() {
        var frame = [UInt8](repeating: 0, count: 192)
        frame.withUnsafeMutableBytes { base in
            for index in 0...1 {
                let item = base.baseAddress!.advanced(by: index * 96)
                item.storeBytes(of: Int32(index+1), toByteOffset: 16, as: Int32.self)
                item.storeBytes(of: Int32(index+3), toByteOffset: 20, as: Int32.self)
                item.storeBytes(of: Float(0.25), toByteOffset: 32, as: Float.self)
                item.storeBytes(of: Float(0.75), toByteOffset: 36, as: Float.self)
                item.storeBytes(of: Float(0.4), toByteOffset: 48, as: Float.self)
                item.storeBytes(of: Float(100 * index), toByteOffset: 52, as: Float.self)
            }
        }
        let both = frame.withUnsafeBytes { PadSample.decode($0.baseAddress, count: 2)! }
        precondition(both.count == 2 && both[0].y == 0.25 && both[0].x == 0.25)
        let soft = both[0]
        let hard = PadSample(id: soft.id, x: soft.x, y: soft.y, contact: soft.contact, pressure: 110)
        precondition(soft.strength(simultaneous: false) < hard.strength(simultaneous: false))
        precondition(PadSample(id: 99, x: 0, y: 0, contact: soft.contact, pressure: 0)
                        .strength(simultaneous: false) == soft.strength(simultaneous: false))
        var tracker = TapTracker()
        let first = tracker.update(both, at: 2)
        precondition(first.count == 2 && (first[1]["force"] as! Double) > (first[0]["force"] as! Double))
        precondition(tracker.update([soft], at: 2.01).first?["phase"] as? String == "ended")
        precondition(tracker.update([hard], at: 2.060).isEmpty)
        precondition(tracker.update([], at: 2.067).first?["phase"] as? String == "ended")
        precondition(tracker.update([hard], at: 2.079).first?["phase"] as? String == "began")
        for state in [0,1,2,5,6,7] {
            frame[20] = UInt8(state)
            let contacts = frame.withUnsafeBytes { PadSample.decode($0.baseAddress, count: 1) }
            precondition(contacts?.isEmpty == true)
        }
        print("Sensor layout, hover rejection, no-click force response and single strike per contact passed.")
    }

    static func main() async throws {
        checkTaps()
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        var contacts = ContactMap()
        let upperLeft = CGPoint(x: 0, y: 1)
        let lowerRight = CGPoint(x: 1, y: 0)
        let a = contacts.update("a" as NSString, at: upperLeft, phase: .began)!
        let b = contacts.update("b" as NSString, at: lowerRight, phase: .began)!
        assert(a["x"] as? Double == 0 && a["y"] as? Double == 0)
        assert(b["x"] as? Double == 1 && b["y"] as? Double == 1)
        assert(a["id"] as? String != b["id"] as? String)
        assert(contacts.update("a" as NSString, at: lowerRight, phase: .began) == nil)
        let moved = contacts.update("a" as NSString, at: lowerRight, phase: .moved)!
        assert(moved["id"] as? String == a["id"] as? String)
        assert(contacts.update("a" as NSString, at: lowerRight, phase: .ended) != nil)
        assert(contacts.update("b" as NSString, at: upperLeft, phase: .cancelled) != nil)
        assert(contacts.update("b" as NSString, at: lowerRight, phase: .moved) == nil)
        let next = contacts.update("a" as NSString, at: upperLeft, phase: .began)!
        assert(next["id"] as? String != a["id"] as? String)
        print("Contact lifecycle, identity reuse and coordinate conversion passed.")

        let page = Bundle.main.bundleURL.appendingPathComponent("check-\(UUID().uuidString).html")
        defer { try? FileManager.default.removeItem(at: page) }
        try """
        <script>
        window.handpanNativeMode = active => { window.mode = active }
        window.handpanTouches = data => { window.batch = data }
        window.webkit.messageHandlers.trackpad.postMessage(false)
        </script>
        """.write(to: page, atomically: true, encoding: .utf8)

        let window = HandpanWindow(page: page)
        defer { window.close() }
        let views = window.contentView!.subviews
        let web = views.compactMap { $0 as? WKWebView }.first!
        let pad = views.compactMap { $0 as? TrackpadView }.first!
        try await waitFor("""
            window.mode === false && typeof window.webkit.messageHandlers.fullscreen.postMessage === 'function'
            """, in: web)
        precondition(pad.isHidden)
        pad.onContacts?([a, b])
        let received = try await web.evaluateJavaScript("""
            window.batch?.length === 2 && batch[0].phase === 'began' && batch[1].y === 1
            """)
        precondition(received as? Bool == true)
        print("WebKit file loading, mode callback and simultaneous contact delivery passed.")

        if let studio = CommandLine.arguments.dropFirst().first {
            try await checkStudio(page: URL(fileURLWithPath: studio))
        }
    }
}
