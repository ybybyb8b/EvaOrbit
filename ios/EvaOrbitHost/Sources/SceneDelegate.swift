import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var hasPresentedSubscriptionPoC = false

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene,
              let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }

        let controller = appDelegate.makeRootController()
        // Set the validated launch URL before assigning the root, as in the previous startup flow.
        open(connectionOptions.urlContexts, in: controller)
        #if DEBUG || PARLOR_SUBSCRIPTION_POC
        if shouldPresentSubscriptionPoC {
            controller.openDeepLink(URL(string: "evaorbit-trackers-poc://open/ai")!)
        }
        #endif

        let window = UIWindow(windowScene: windowScene)
        window.overrideUserInterfaceStyle = NativeLoadingTheme.currentAppearanceMode.interfaceStyle
        window.rootViewController = controller
        self.window = window
        window.makeKeyAndVisible()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        guard let controller = window?.rootViewController as? WebViewController else { return }
        (UIApplication.shared.delegate as? AppDelegate)?.sceneDidBecomeActive()
        controller.notifyApplicationDidBecomeActive()

        #if DEBUG || PARLOR_SUBSCRIPTION_POC
        if shouldPresentSubscriptionPoC, !hasPresentedSubscriptionPoC {
            hasPresentedSubscriptionPoC = true
            controller.present(UINavigationController(rootViewController: SIWCViewController()), animated: false)
        }
        #endif
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let controller = window?.rootViewController as? WebViewController else { return }
        open(URLContexts, in: controller)
    }

    private func open(_ contexts: Set<UIOpenURLContext>, in controller: WebViewController) {
        for context in contexts where controller.openDeepLink(context.url) { break }
    }

    #if DEBUG || PARLOR_SUBSCRIPTION_POC
    private var shouldPresentSubscriptionPoC: Bool {
        HostConfiguration.production.localTrackers &&
            (ProcessInfo.processInfo.arguments.contains("--parlor-subscription-poc") ||
             Bundle.main.object(forInfoDictionaryKey: "EvaOrbitSubscriptionPoCEnabled") as? String == "YES")
    }
    #endif
}
