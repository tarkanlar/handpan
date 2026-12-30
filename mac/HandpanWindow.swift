import AppKit
import WebKit

final class HandpanWindow: NSWindow, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private static let pumpit = URL(string: "https://pumpit.app/")!
    private let web: WKWebView
    private let pad: TrackpadView
    private let page: URL

    init(page: URL) {
        self.page = page
        let available = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 900)
        let size = NSSize(width: min(1240, available.width - 30), height: min(800, available.height - 70))
        let frame = NSRect(origin: .zero, size: size)
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: frame, configuration: config)
        pad = TrackpadView(frame: frame)
        super.init(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                   backing: .buffered, defer: false)
        title = "Handpan"
        delegate = self
        appearance = NSAppearance(named: .darkAqua)
        backgroundColor = NSColor(srgbRed: 16/255, green: 20/255, blue: 25/255, alpha: 1)
        web.underPageBackgroundColor = backgroundColor
        isReleasedWhenClosed = false
        contentMinSize = NSSize(width: 760, height: 540)
        acceptsMouseMovedEvents = true
        center()

        web.navigationDelegate = self
        web.configuration.userContentController.add(self, name: "trackpad")
        web.configuration.userContentController.add(self, name: "fullscreen")
        // Keep external navigation out of the web view. The isolated handler
        // accepts a trusted banner click and never accepts a URL from page code.
        web.configuration.userContentController.add(self, contentWorld: .defaultClient, name: "openPumpit")
        web.configuration.userContentController.addUserScript(WKUserScript(source: """
            document.addEventListener('click', event => {
                if (!event.isTrusted || event.button !== 0) return
                const link = event.target.closest('a')
                if (link?.href !== '\(Self.pumpit.absoluteString)') return
                event.preventDefault()
                window.webkit.messageHandlers.openPumpit.postMessage(true)
            }, true)
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
        web.autoresizingMask = [.width, .height]
        contentView?.addSubview(web)
        contentView?.addSubview(pad)
        pad.onContacts = { [weak web] touches in
            web?.callAsyncJavaScript("window.handpanTouches?.(touches)", arguments: ["touches": touches],
                                     in: nil, in: .page, completionHandler: nil)
        }
        pad.onFallback = { [weak web] in
            web?.evaluateJavaScript("window.handpanNativeMode?.(true, false)")
        }
        makeFirstResponder(web)
        web.loadFileURL(page, allowingReadAccessTo: page)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        if message.name == "openPumpit" {
            guard message.webView === web, web.url == page else { return }
            NSWorkspace.shared.open(Self.pumpit)
            return
        }
        if message.name == "fullscreen" {
            toggleFullScreen(nil)
            return
        }
        guard let enabled = message.body as? Bool else { return }
        if !enabled { pad.end() }
        let active = enabled && pad.begin()
        web.evaluateJavaScript("window.handpanNativeMode?.(\(active), \(pad.usingSensor))")
    }

    func releasePad() {
        guard !pad.isHidden else { return }
        pad.end()
        web.evaluateJavaScript("window.handpanNativeMode?.(false)")
    }

    // Escape always works, including when a web control has keyboard focus.
    override func sendEvent(_ event: NSEvent) {
        if event.type == .keyDown, event.keyCode == 53, !pad.isHidden {
            releasePad()
            return
        }
        super.sendEvent(event)
    }

    func windowDidResignKey(_ notification: Notification) { releasePad() }
    func windowDidEnterFullScreen(_ notification: Notification) {
        web.evaluateJavaScript("window.handpanNativeFullscreen?.(true)")
    }

    func windowDidExitFullScreen(_ notification: Notification) {
        web.evaluateJavaScript("window.handpanNativeFullscreen?.(false)")
    }

    func windowWillClose(_ notification: Notification) {
        releasePad()
        web.configuration.userContentController.removeScriptMessageHandler(forName: "trackpad")
        web.configuration.userContentController.removeScriptMessageHandler(forName: "fullscreen")
        web.configuration.userContentController.removeScriptMessageHandler(forName: "openPumpit",
                                                                            contentWorld: .defaultClient)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pad.end()
        web.reload()
    }

    // The local page is the only origin with access to the trackpad bridge.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == page ? .allow : .cancel)
    }
}
