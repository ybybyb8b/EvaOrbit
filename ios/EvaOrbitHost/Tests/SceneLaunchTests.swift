import UIKit
import XCTest
@testable import EvaOrbitHost

final class SceneLaunchTests: XCTestCase {
    @MainActor
    func testInstalledHostConnectsAVisibleSceneWithItsWebController() async throws {
        let application = UIApplication.shared
        let plist = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "UIApplicationSceneManifest") as? [String: Any])
        XCTAssertEqual(plist["UIApplicationSupportsMultipleScenes"] as? Bool, false)
        var host: UIWindowScene?
        for _ in 0..<40 {
            host = application.connectedScenes.compactMap { $0 as? UIWindowScene }
                .first { $0.delegate is SceneDelegate && $0.windows.contains { window in
                    !window.isHidden && window.rootViewController is WebViewController
                } }
            if host != nil { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        let scene = try XCTUnwrap(host, "The app must launch into a visible UIKit window scene")
        let delegate = try XCTUnwrap(scene.delegate as? SceneDelegate)
        let window = try XCTUnwrap(delegate.window)
        XCTAssertTrue(window.windowScene === scene)
        let controller = try XCTUnwrap(window.rootViewController as? WebViewController)
        controller.loadViewIfNeeded()
        XCTAssertTrue(controller.isViewLoaded)
        XCTAssertFalse(controller.openDeepLink(try XCTUnwrap(URL(string: "https://invalid.example/days"))))
    }
}
