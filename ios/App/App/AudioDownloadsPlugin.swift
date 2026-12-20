import Foundation
import Capacitor

/// Recitations saved on the phone. A background URLSession does the work, so downloads carry on
/// when the app is closed. Files live in Library/QuranAudio and are left out of backups.
final class AudioDownloads: NSObject, URLSessionDownloadDelegate {
    static let shared = AudioDownloads()
    static let sessionId = "com.nusratwaliventures.masteringquran.audio"

    var onChange: (() -> Void)?
    /// Given by iOS when it wakes the app for finished downloads.
    var backgroundDone: (() -> Void)?

    private struct Progress { var bytes: Int64; var total: Int64; var started: Bool }
    private var progress: [String: Progress] = [:]
    private var lastChange = Date.distantPast
    private let lock = NSLock()
    private let failedKey = "audio-downloads-failed"

    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
        config.sessionSendsLaunchEvents = true
        config.isDiscretionary = false
        config.httpMaximumConnectionsPerHost = 2
        config.timeoutIntervalForResource = 7 * 86_400
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    let folder: URL = {
        var url = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("QuranAudio", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
        return url
    }()

    static func isId(_ id: String) -> Bool { id.range(of: "^[0-9]+-[0-9]+$", options: .regularExpression) != nil }
    private func audio(_ id: String) -> URL { folder.appendingPathComponent("\(id).mp3") }
    private func meta(_ id: String) -> URL { folder.appendingPathComponent("\(id).json") }

    private var failed: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: failedKey) ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: failedKey) }
    }
    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    /// Connects to downloads that went on while the app was closed.
    func wake() { _ = session }

    func start(id: String, url: URL, meta text: String, total: Int64, wifiOnly: Bool) throws {
        try text.write(to: meta(id), atomically: true, encoding: .utf8)
        session.getAllTasks { tasks in
            tasks.filter { $0.taskDescription == id }.forEach { $0.cancel() }
            self.locked {
                self.failed.remove(id)
                self.progress[id] = Progress(bytes: 0, total: total, started: false)
            }
            var request = URLRequest(url: url)
            request.allowsCellularAccess = !wifiOnly
            let task = self.session.downloadTask(with: request)
            task.taskDescription = id
            if total > 0 { task.countOfBytesClientExpectsToReceive = total }
            task.resume()
            self.changed(now: true)
        }
    }

    func cancel(_ ids: Set<String>, done: @escaping () -> Void) {
        session.getAllTasks { tasks in
            tasks.filter { ids.contains($0.taskDescription ?? "") }.forEach { $0.cancel() }
            self.locked {
                self.failed.subtract(ids)
                ids.forEach { self.progress[$0] = nil }
            }
            done()
        }
    }

    func remove(_ ids: Set<String>, done: @escaping () -> Void) {
        cancel(ids) {
            // Under the lock, so one that finishes at this moment cannot come back or count as failed.
            self.locked {
                for id in ids {
                    try? FileManager.default.removeItem(at: self.audio(id))
                    try? FileManager.default.removeItem(at: self.meta(id))
                }
                self.failed.subtract(ids)
            }
            done()
        }
    }

    func metaText(_ id: String) -> String? { try? String(contentsOf: meta(id), encoding: .utf8) }

    func list(_ done: @escaping ([String: Any]) -> Void) {
        session.getAllTasks { tasks in
            var items: [String: [String: Any]] = [:]
            let (progress, failed) = self.locked { (self.progress, self.failed) }
            for id in failed { items[id] = ["id": id, "state": "failed", "bytes": 0, "total": 0] }
            for task in tasks where task.state == .running || task.state == .suspended {
                guard let id = task.taskDescription else { continue }
                let known = progress[id]
                let bytes = max(task.countOfBytesReceived, known?.bytes ?? 0)
                items[id] = ["id": id, "state": bytes > 0 ? "running" : "waiting", "bytes": Int(bytes), "total": Int(max(task.countOfBytesExpectedToReceive, known?.total ?? 0))]
            }
            let files = (try? FileManager.default.contentsOfDirectory(at: self.folder, includingPropertiesForKeys: [.fileSizeKey])) ?? []
            for file in files where file.pathExtension == "mp3" {
                let id = file.deletingPathExtension().lastPathComponent
                let size = (try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                items[id] = ["id": id, "state": "done", "bytes": size, "total": size, "path": file.absoluteString]
            }
            let space = try? self.folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage
            done(["items": Array(items.values), "free": Int(space ?? 0)])
        }
    }

    private func changed(now: Bool = false) {
        let tell: Bool = locked {
            guard now || Date().timeIntervalSince(lastChange) > 0.7 else { return false }
            lastChange = Date()
            return true
        }
        if tell { onChange?() }
    }

    // MARK: URLSessionDownloadDelegate

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        guard let id = downloadTask.taskDescription else { return }
        locked { progress[id] = Progress(bytes: totalBytesWritten, total: max(totalBytesExpectedToWrite, 0), started: true) }
        changed()
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let id = downloadTask.taskDescription, Self.isId(id) else { return }
        let size = (try? location.resourceValues(forKeys: [.fileSizeKey]).fileSize).flatMap { $0 } ?? 0
        let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 0
        let type = downloadTask.response?.mimeType ?? ""
        let expected = downloadTask.countOfBytesExpectedToReceive
        // A cut-off file or an error page is never kept as a recitation.
        let good = (200...299).contains(status) && type.hasPrefix("audio") && size > 10_000 && (expected <= 0 || Int64(size) == expected)
        lock.lock()
        defer { lock.unlock() }
        guard FileManager.default.fileExists(atPath: meta(id).path) else { return }
        guard good else {
            failed.insert(id)
            return
        }
        do {
            try? FileManager.default.removeItem(at: audio(id))
            try FileManager.default.moveItem(at: location, to: audio(id))
            // Readable while the phone is locked, so a playlist can go on to the next surah.
            try? FileManager.default.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: audio(id).path)
        } catch {
            failed.insert(id)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let id = task.taskDescription else { return }
        let cancelled = (error as NSError?)?.code == NSURLErrorCancelled
        locked {
            if !cancelled { progress[id] = nil }
            if error != nil && !cancelled && FileManager.default.fileExists(atPath: meta(id).path) { failed.insert(id) }
        }
        changed(now: true)
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        DispatchQueue.main.async {
            self.backgroundDone?()
            self.backgroundDone = nil
        }
    }
}

@objc(AudioDownloadsPlugin)
class AudioDownloadsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AudioDownloadsPlugin"
    let jsName = "AudioDownloads"
    let pluginMethods: [CAPPluginMethod] = ["start", "cancel", "remove", "list", "meta"].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    override func load() {
        AudioDownloads.shared.wake()
        AudioDownloads.shared.onChange = { [weak self] in
            AudioDownloads.shared.list { self?.notifyListeners("change", data: $0) }
        }
    }

    private func ids(_ call: CAPPluginCall) -> Set<String> { Set((call.getArray("ids", String.self) ?? []).filter(AudioDownloads.isId)) }

    @objc func start(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), AudioDownloads.isId(id), let url = call.getString("url").flatMap(URL.init(string:)), url.scheme == "https" else {
            call.reject("Bad download")
            return
        }
        do {
            try AudioDownloads.shared.start(id: id, url: url, meta: call.getString("meta") ?? "{}", total: Int64(call.getDouble("total") ?? 0), wifiOnly: call.getBool("wifiOnly") ?? true)
            call.resolve()
        } catch {
            call.reject("Could not save on this phone", nil, error)
        }
    }

    @objc func cancel(_ call: CAPPluginCall) { AudioDownloads.shared.cancel(ids(call)) { call.resolve() } }
    @objc func remove(_ call: CAPPluginCall) { AudioDownloads.shared.remove(ids(call)) { call.resolve() } }
    @objc func list(_ call: CAPPluginCall) { AudioDownloads.shared.list { call.resolve($0) } }
    @objc func meta(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), AudioDownloads.isId(id), let text = AudioDownloads.shared.metaText(id) else {
            call.reject("Not found")
            return
        }
        call.resolve(["meta": text])
    }
}
