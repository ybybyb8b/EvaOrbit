import Foundation

private struct HealthUploadEnvelope: Encodable {
    let snapshots: [HealthOutboxSnapshot]
    let bodyMassChanges: [HealthBodyMassChange]
    let menstrualFlowChanges: [HealthMenstrualFlowChange]
    let readChanges: [HealthReadChange]
}

final class HealthUploadManager: NSObject {
    static let sessionIdentifier = "com.evaorbit.nativehost.healthkit-upload"
    private let store: HealthLocalStore
    private let credentialStore: HealthCredentialStore
    private let queue = DispatchQueue(label: "com.evaorbit.health-upload")
    private var backgroundCompletionHandler: (() -> Void)?
    private var uploadInProgress = false
    var onReadDataUploaded: (() -> Void)?

    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.background(withIdentifier: Self.sessionIdentifier)
        configuration.sessionSendsLaunchEvents = true
        configuration.isDiscretionary = false
        configuration.waitsForConnectivity = true
        configuration.timeoutIntervalForRequest = 60
        return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    }()

    init(store: HealthLocalStore, credentialStore: HealthCredentialStore) {
        self.store = store
        self.credentialStore = credentialStore
        super.init()
        _ = session
        try? store.recoverInflight()
    }

    var installationID: String { credentialStore.installationID }
    var isCredentialConfigured: Bool { credentialStore.isConfigured }

    func configure(credential: String, ingestURL: URL) throws {
        try credentialStore.configure(credential: credential, ingestURL: ingestURL)
        flush()
    }

    func clearCredential() { credentialStore.clearCredential() }

    func flush() {
        queue.async { [weak self] in self?.startNextBatch() }
    }

    func handleEvents(completionHandler: @escaping () -> Void) {
        queue.async { [weak self] in self?.backgroundCompletionHandler = completionHandler }
    }

    private func startNextBatch() {
        guard !uploadInProgress else { return }
        guard let credential = credentialStore.credential, let ingestURL = credentialStore.ingestURL else { return }
        var claimed: [HealthOutboxSnapshot] = []
        var bodyMass: [HealthBodyMassChange] = []
        var menstrualFlow: [HealthMenstrualFlowChange] = []
        var readItems: [HealthReadOutboxItem] = []
        do {
            claimed = try store.takePendingBatch(limit: 50)
            bodyMass = try store.takePendingBodyMassBatch(limit: max(0, 50 - claimed.count))
            menstrualFlow = try store.takePendingMenstrualFlowBatch(limit: max(0, 50 - claimed.count - bodyMass.count))
            readItems = try store.takePendingReadBatch(limit: max(0, 50 - claimed.count - bodyMass.count - menstrualFlow.count))
            guard !claimed.isEmpty || !bodyMass.isEmpty || !menstrualFlow.isEmpty || !readItems.isEmpty else { return }
            uploadInProgress = true
            let batchID = UUID().uuidString.lowercased()
            let fileURL = try uploadFileURL(batchID: batchID)
            try JSONEncoder().encode(HealthUploadEnvelope(snapshots: claimed, bodyMassChanges: bodyMass, menstrualFlowChanges: menstrualFlow, readChanges: readItems.map(\.change))).write(to: fileURL, options: .atomic)
            var request = URLRequest(url: ingestURL)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("Bearer \(credential)", forHTTPHeaderField: "Authorization")
            request.setValue(credentialStore.installationID, forHTTPHeaderField: "X-EvaOrbit-Installation-Id")
            let task = session.uploadTask(with: request, fromFile: fileURL)
            task.taskDescription = "\(batchID)|\(claimed.map { String($0.id) }.joined(separator: ","))|\(bodyMass.map { String($0.id) }.joined(separator: ","))|\(menstrualFlow.map { String($0.id) }.joined(separator: ","))|\(readItems.map { String($0.id) }.joined(separator: ","))"
            HealthDiagnostics.log("upload=start energy=\(claimed.count) body-mass=\(bodyMass.count) menstrual-flow=\(menstrualFlow.count) read=\(readItems.count) pending=\(store.pendingCount())")
            let sleepCount = readItems.filter { $0.change.metric == .sleep }.count
            if sleepCount > 0 {
                HealthDiagnostics.log("metric=sleep upload=start batch=\(batchID) count=\(sleepCount)")
            }
            task.resume()
        } catch {
            uploadInProgress = false
            if !claimed.isEmpty { try? store.failUpload(ids: claimed.map(\.id), reason: "upload preparation failed") }
            if !bodyMass.isEmpty { try? store.failBodyMassUpload(ids: bodyMass.map(\.id), reason: "upload preparation failed") }
            if !menstrualFlow.isEmpty { try? store.failMenstrualFlowUpload(ids: menstrualFlow.map(\.id), reason: "upload preparation failed") }
            if !readItems.isEmpty { try? store.failReadUpload(ids: readItems.map(\.id), reason: "upload preparation failed") }
            HealthDiagnostics.log("upload=prepare-failed error=\(HealthDiagnostics.safe(error))")
        }
    }

    private func uploadFileURL(batchID: String) throws -> URL {
        let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("EvaOrbitHealth/Uploads", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        return root.appendingPathComponent("\(batchID).json")
    }

    private func parseTask(_ task: URLSessionTask) -> (batchID: String, energyIDs: [Int64], bodyMassIDs: [Int64], menstrualFlowIDs: [Int64], readIDs: [Int64]) {
        let parts = (task.taskDescription ?? "").split(separator: "|", maxSplits: 4, omittingEmptySubsequences: false).map(String.init)
        guard parts.count >= 3 else { return ("", [], [], [], []) }
        func ids(_ index: Int) -> [Int64] { parts.count > index ? parts[index].split(separator: ",").compactMap { Int64($0) } : [] }
        return (parts[0], ids(1), ids(2), ids(3), ids(4))
    }

    private func removeUploadFile(batchID: String) {
        guard !batchID.isEmpty, let url = try? uploadFileURL(batchID: batchID) else { return }
        try? FileManager.default.removeItem(at: url)
    }
}

extension HealthUploadManager: URLSessionTaskDelegate, URLSessionDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        let description = parseTask(task)
        let status = (task.response as? HTTPURLResponse)?.statusCode
        queue.async { [weak self] in
            guard let self else { return }
            self.uploadInProgress = false
            if !description.readIDs.isEmpty {
                HealthDiagnostics.log("read-upload=response batch=\(description.batchID) status=\(status.map { String($0) } ?? "none") transport-error=\(error != nil)")
            }
            defer { self.removeUploadFile(batchID: description.batchID) }
            do {
                if error == nil, let status, (200..<300).contains(status) {
                    try self.store.completeUpload(ids: description.energyIDs)
                    try self.store.completeBodyMassUpload(ids: description.bodyMassIDs)
                    try self.store.completeMenstrualFlowUpload(ids: description.menstrualFlowIDs)
                    try self.store.completeReadUpload(ids: description.readIDs)
                    if !description.readIDs.isEmpty {
                        DispatchQueue.main.async { [weak self] in self?.onReadDataUploaded?() }
                    }
                    HealthDiagnostics.log("upload=success status=\(status) count=\(description.energyIDs.count + description.bodyMassIDs.count + description.menstrualFlowIDs.count + description.readIDs.count) pending=\(self.store.pendingCount())")
                    self.startNextBatch()
                } else {
                    let reason: String
                    if let error { reason = NativeDiagnostics.summary(NativeDiagnostics.capture(error, operation: "Apple Health · upload")) }
                    else if let status { reason = NativeDiagnostics.marked("Apple Health · upload · HTTP \(status)", code: "http_\(status)") }
                    else { reason = NativeDiagnostics.marked("Apple Health · upload: No HTTP response was received.", code: "http_response_missing") }
                    try self.store.failUpload(ids: description.energyIDs, reason: reason)
                    try self.store.failBodyMassUpload(ids: description.bodyMassIDs, reason: reason)
                    try self.store.failMenstrualFlowUpload(ids: description.menstrualFlowIDs, reason: reason)
                    try self.store.failReadUpload(ids: description.readIDs, reason: reason)
                    HealthDiagnostics.log("upload=failed status=\(status.map { String($0) } ?? "none") count=\(description.energyIDs.count + description.bodyMassIDs.count + description.menstrualFlowIDs.count + description.readIDs.count)")
                }
            } catch {
                HealthDiagnostics.log("upload=state-failed error=\(HealthDiagnostics.safe(error))")
            }
        }
    }

    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        queue.async { [weak self] in
            guard let completion = self?.backgroundCompletionHandler else { return }
            self?.backgroundCompletionHandler = nil
            DispatchQueue.main.async(execute: completion)
        }
    }
}
