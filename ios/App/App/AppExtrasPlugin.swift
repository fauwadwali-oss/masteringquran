import UIKit
import Capacitor
import WidgetKit

/// Small things the web part of the app cannot do: hand data to the widgets, and start the reader's own shortcut.
@objc(AppExtrasPlugin)
class AppExtrasPlugin: CAPPlugin, CAPBridgedPlugin {
    static let group = "group.com.nusratwaliventures.masteringquran"

    let identifier = "AppExtrasPlugin"
    let jsName = "AppExtras"
    let pluginMethods: [CAPPluginMethod] = ["saveWidgets", "openShortcuts", "runShortcut"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    @objc func saveWidgets(_ call: CAPPluginCall) {
        guard let data = call.getString("data"), let store = UserDefaults(suiteName: Self.group) else {
            call.reject("No shared storage")
            return
        }
        if store.string(forKey: "widgets") != data {
            store.set(data, forKey: "widgets")
            for kind in ["NextPrayer", "TodaysReading"] { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
        }
        call.resolve()
    }

    /// Opens the Shortcuts app.
    @objc func openShortcuts(_ call: CAPPluginCall) { open("shortcuts://", call) }

    /// Runs the shortcut the reader made, with the number of minutes as its input.
    @objc func runShortcut(_ call: CAPPluginCall) {
        var parts = URLComponents(string: "shortcuts://x-callback-url/run-shortcut")!
        parts.queryItems = [
            URLQueryItem(name: "name", value: call.getString("name") ?? ""),
            URLQueryItem(name: "input", value: "text"),
            URLQueryItem(name: "text", value: String(call.getInt("minutes") ?? 20)),
            URLQueryItem(name: "x-success", value: "masteringquran://open/praying"),
            URLQueryItem(name: "x-cancel", value: "masteringquran://open/praying"),
            URLQueryItem(name: "x-error", value: "masteringquran://open/praying-setup"),
        ]
        open(parts.url?.absoluteString ?? "", call)
    }

    private func open(_ link: String, _ call: CAPPluginCall) {
        guard let url = URL(string: link) else {
            call.resolve(["opened": false])
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { call.resolve(["opened": $0]) }
        }
    }
}
