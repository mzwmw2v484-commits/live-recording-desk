import AppKit

final class Launcher: NSObject, NSApplicationDelegate {
    private let service = Process()
    private var launchTime = Date()

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let resources = Bundle.main.resourceURL else { return }
        let chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        guard FileManager.default.isExecutableFile(atPath: chrome) else {
            show("请先将 Google Chrome 安装到“应用程序”，再打开录制台。")
            NSApp.terminate(nil)
            return
        }
        service.executableURL = resources.appendingPathComponent("node")
        service.arguments = ["studio.cjs"]
        service.currentDirectoryURL = resources
        service.terminationHandler = { _ in
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
        do { try service.run() }
        catch {
            show(error.localizedDescription)
            NSApp.terminate(nil)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if service.isRunning && Date().timeIntervalSince(launchTime) > 2 {
            kill(service.processIdentifier, SIGUSR1)
        }
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        if service.isRunning { service.terminate() }
    }

    private func show(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "直播录制台"
        alert.informativeText = message
        alert.runModal()
    }
}

let app = NSApplication.shared
let launcher = Launcher()
app.delegate = launcher
app.setActivationPolicy(.accessory)
app.run()
