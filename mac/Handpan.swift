import AppKit

@main
@MainActor
final class Handpan: NSObject, NSApplicationDelegate {
    private var window: HandpanWindow?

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
    }

    func applicationWillResignActive(_ notification: Notification) { window?.releasePad() }
    func applicationWillTerminate(_ notification: Notification) { window?.releasePad() }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
