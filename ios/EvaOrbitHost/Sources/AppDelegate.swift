import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    private let hostConfiguration = HostConfiguration.production
    private let healthKitCoordinator: HealthKitCoordinator
    private let notificationManager = NotificationManager()
    private let eventKitSyncEngine = EventKitSyncEngine()

    override init() {
        let store = try! HealthLocalStore()
        let credentialStore = HealthCredentialStore()
        let uploader = HealthUploadManager(store: store, credentialStore: credentialStore)
        healthKitCoordinator = HealthKitCoordinator(healthKit: SystemHealthKitClient(), store: store, uploader: uploader)
        super.init()
    }

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Device integrations are process-wide, including background-only launches.
        healthKitCoordinator.restoreAtLaunch()
        return true
    }

    func makeRootController() -> WebViewController {
        let controller = WebViewController(configuration: hostConfiguration, healthKitCoordinator: healthKitCoordinator, notificationManager: notificationManager, eventKitSyncEngine: eventKitSyncEngine)
        eventKitSyncEngine.onStoreChanged = { [weak controller] in controller?.notifyEventKitStoreChanged() }
        return controller
    }

    func sceneDidBecomeActive() {
        healthKitCoordinator.applicationDidBecomeActive()
    }

    func application(
        _ application: UIApplication,
        handleEventsForBackgroundURLSession identifier: String,
        completionHandler: @escaping () -> Void
    ) {
        guard identifier == HealthUploadManager.sessionIdentifier else {
            completionHandler()
            return
        }
        healthKitCoordinator.handleBackgroundSessionEvents(completionHandler: completionHandler)
    }
}
