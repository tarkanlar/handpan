import AppKit

@main
@MainActor
final class Handpan: NSObject, NSApplicationDelegate {
    private var window: HandpanWindow?
    private var pendingBrowser = false
    private var browserID: String?
    private var disconnect: NSMenuItem?
    private lazy var link = BrowserLink(sensor: ForcePad()) { [weak self] in
        guard let id = self?.browserID else { return false }
        return NSWorkspace.shared.frontmostApplication?.bundleIdentifier == id && !NSApp.isActive
    }

    static func main() {
        let app = NSApplication.shared
        let delegate = Handpan()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html") else {
            NSApp.terminate(nil)
            return
        }
        let menu = NSMenu()
        let app = NSMenu(title: "Handpan")
        menu.addItem(withTitle: "Handpan", action: nil, keyEquivalent: "").submenu = app
        let open = app.addItem(withTitle: "Play in Browser", action: #selector(playInBrowser), keyEquivalent: "b")
        open.target = self
        disconnect = app.addItem(withTitle: "Disconnect Browser", action: #selector(endLink), keyEquivalent: "")
        disconnect?.target = self
        disconnect?.isHidden = true
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Handpan", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(.separator())
        app.addItem(withTitle: "Quit Handpan", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let controls = NSMenu(title: "Window")
        menu.addItem(withTitle: "Window", action: nil, keyEquivalent: "").submenu = controls
        controls.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        controls.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        controls.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)),
                         keyEquivalent: "f").keyEquivalentModifierMask = [.command, .control]
        NSApp.mainMenu = menu

        window = HandpanWindow(page: page)
        window?.makeKeyAndOrderFront(nil)
        if #available(macOS 14, *) { NSApp.activate() } else { NSApp.activate(ignoringOtherApps: true) }
        link.onClose = { [weak self] in
            self?.browserID = nil
            self?.disconnect?.isHidden = true
            self?.window?.title = "Handpan"
        }
        link.onError = { [weak self] in self?.report($0) }
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(frontAppChanged(_:)),
            name: NSWorkspace.didActivateApplicationNotification, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(willSleep(_:)),
            name: NSWorkspace.willSleepNotification, object: nil)
        if pendingBrowser { playInBrowser() }
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        // The link never accepts a destination, port or credentials from a caller.
        guard urls.contains(where: { $0.absoluteString == "pumpit-handpan://connect" ||
                                     $0.absoluteString == "pumpit-handpan://connect/" }) else { return }
        if window == nil { pendingBrowser = true } else { playInBrowser() }
    }

    @objc private func playInBrowser() {
        let ws = NSWorkspace.shared
        let site = URL(string: "https://handpan.pumpit.app/")!
        let supported = ["com.google.Chrome", "com.brave.Browser", "com.microsoft.edgemac",
                         "company.thebrowser.Browser", "org.chromium.Chromium", "com.vivaldi.Vivaldi"]
        let preferred = ws.urlForApplication(toOpen: site).flatMap { Bundle(url: $0)?.bundleIdentifier }
        let browsers = [preferred].compactMap { $0 }.filter(supported.contains) + supported
        guard let browser = browsers.lazy.compactMap({ ws.urlForApplication(withBundleIdentifier: $0) }).first,
              let id = Bundle(url: browser)?.bundleIdentifier else {
            report("Open the website in Chrome or Brave to use the trackpad link. You can also play directly in this window.")
            return
        }
        window?.releasePad()
        link.close()
        browserID = id
        disconnect?.isHidden = false
        window?.title = "Handpan · Browser linked"
        do {
            try link.open { [weak self] url in
                ws.open([url], withApplicationAt: browser, configuration: .init()) { _, error in
                    guard error != nil else { return }
                    DispatchQueue.main.async {
                        self?.endLink()
                        self?.report("Could not open the linked tab. Try Play in Browser again.")
                    }
                }
            }
        } catch {
            endLink()
            report("Could not start the local trackpad link.")
        }
    }

    private func report(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "Handpan for Mac"
        alert.informativeText = message
        if let window { alert.beginSheetModal(for: window) }
    }

    @objc private func frontAppChanged(_ note: Notification) { link.checkFocus() }
    @objc private func willSleep(_ note: Notification) { endLink() }
    @objc private func endLink() { link.close() }
    func applicationDidBecomeActive(_ notification: Notification) { link.checkFocus() }
    func applicationWillResignActive(_ notification: Notification) { window?.releasePad() }
    func applicationWillTerminate(_ notification: Notification) {
        NSWorkspace.shared.notificationCenter.removeObserver(self)
        endLink()
        window?.releasePad()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
