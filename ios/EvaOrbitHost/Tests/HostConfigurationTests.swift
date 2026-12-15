import XCTest
import WebKit
@testable import EvaOrbitHost

final class HostConfigurationTests: XCTestCase {
    func testAllowsOnlyTheConfiguredHTTPSOrigin() throws {
        let configuration = try XCTUnwrap(HostConfiguration(validating: URL(string: "https://eva-orbit.vercel.app")!))

        XCTAssertTrue(configuration.allows(URL(string: "https://eva-orbit.vercel.app/login?next=%2F")!))
        XCTAssertTrue(configuration.allows(URL(string: "https://eva-orbit.vercel.app:443/api/tasks")!))
        XCTAssertFalse(configuration.allows(URL(string: "http://eva-orbit.vercel.app")!))
        XCTAssertFalse(configuration.allows(URL(string: "https://example.com")!))
        XCTAssertFalse(configuration.allows(URL(string: "https://eva-orbit.vercel.app.example.com")!))
    }

    func testRejectsNonHTTPSBaseURL() {
        XCTAssertNil(HostConfiguration(validating: URL(string: "http://eva-orbit.vercel.app")!))
    }

    func testNotificationDeepLinksStayOnTheConfiguredOrigin() throws {
        let configuration = try XCTUnwrap(HostConfiguration(validating: URL(string: "https://eva-orbit.vercel.app")!))
        XCTAssertEqual(configuration.navigationURL(for: URL(string: "evaorbit://open/tasks?taskId=123")!)?.absoluteString, "https://eva-orbit.vercel.app/tasks?taskId=123")
        XCTAssertEqual(configuration.navigationURL(for: URL(string: "evaorbit://open/settings/notifications?reminderId=42")!)?.path, "/settings/notifications")
        XCTAssertEqual(configuration.navigationURL(for: URL(string: "evaorbit://open/days")!)?.path, "/days")
        for raw in ["https://example.com/tasks", "evaorbit://other/tasks", "evaorbit://user@open/tasks", "evaorbit://open:443/tasks", "evaorbit://open//example.com/tasks", "evaorbit://open/api/tasks", "evaorbit://open/tasks/../api/tasks", "evaorbit://open/tasks/%2e%2e/api/tasks", "evaorbit://open/eventkit/private"] {
            XCTAssertNil(configuration.navigationURL(for: URL(string: raw)!), raw)
        }
    }

    func testLocalNotificationLinksUseTheLocalSchemeAndKeepQueryAndFragment() throws {
        let local = try XCTUnwrap(HostConfiguration(validating: URL(string: "https://eva-orbit.vercel.app")!, localTrackers: true))
        let link = URL(string: "evaorbit-trackers-poc://open/tasks?taskId=123#details")!
        XCTAssertEqual(local.navigationURL(for: link)?.absoluteString, "https://eva-orbit.vercel.app/tasks?taskId=123#details")
        XCTAssertEqual(local.navigationURL(for: URL(string: "evaorbit-trackers-poc://open/ai?conversation=thread")!)?.absoluteString, "https://eva-orbit.vercel.app/ai?conversation=thread")
        XCTAssertEqual(local.navigationURL(for: URL(string: "evaorbit-trackers-poc://open/days")!)?.path, "/days")
        let online = try XCTUnwrap(HostConfiguration(validating: local.baseURL))
        XCTAssertNil(online.navigationURL(for: link))
        for raw in ["evaorbit-trackers-poc://user@open/tasks", "evaorbit-trackers-poc://open:443/tasks", "evaorbit-trackers-poc://open/tasks/%2e%2e/api/tasks", "evaorbit-trackers-poc://open/eventkit/token"] {
            XCTAssertNil(local.navigationURL(for: URL(string: raw)!), raw)
        }
    }

    func testOneLeafShortcutOnlyOpensFromTrustedPagesAndAcceptsText() throws {
        let base = try XCTUnwrap(URL(string: "https://eva-orbit.vercel.app"))
        let configuration = try XCTUnwrap(HostConfiguration(validating: base))
        let days = base.appendingPathComponent("days")
        var shortcut = URLComponents()
        shortcut.scheme = "shortcuts"
        shortcut.host = "run-shortcut"
        let items = [
            URLQueryItem(name: "name", value: "存到一叶日记"),
            URLQueryItem(name: "input", value: "text"),
            URLQueryItem(name: "text", value: "一段回忆\n正文 & 符号")
        ]
        shortcut.queryItems = items
        let url = try XCTUnwrap(shortcut.url)
        XCTAssertTrue(configuration.allowsOneLeafShortcut(url, from: days))
        XCTAssertFalse(configuration.allowsOneLeafShortcut(url, from: base.appendingPathComponent("settings")))
        XCTAssertFalse(configuration.allowsOneLeafShortcut(url, from: URL(string: "https://example.com/days")!))
        shortcut.queryItems = items + [URLQueryItem(name: "name", value: "其他快捷指令")]
        XCTAssertFalse(configuration.allowsOneLeafShortcut(try XCTUnwrap(shortcut.url), from: days))
        shortcut.queryItems = [URLQueryItem(name: "name", value: "其他快捷指令")] + Array(items.dropFirst())
        XCTAssertFalse(configuration.allowsOneLeafShortcut(try XCTUnwrap(shortcut.url), from: days))
        shortcut.queryItems = [items[0], URLQueryItem(name: "input", value: "clipboard"), items[2]]
        XCTAssertFalse(configuration.allowsOneLeafShortcut(try XCTUnwrap(shortcut.url), from: days))
        shortcut.queryItems = [items[0], items[1], URLQueryItem(name: "text", value: " ")]
        XCTAssertFalse(configuration.allowsOneLeafShortcut(try XCTUnwrap(shortcut.url), from: days))
    }

    func testBridgeBootstrapExposesVersionedCallSurface() {
        XCTAssertTrue(NativeBridge.bootstrapScript.contains("EvaOrbitNative"))
        XCTAssertTrue(NativeBridge.bootstrapScript.contains("version: 1"))
        XCTAssertTrue(NativeBridge.bootstrapScript.contains("evaorbit:native-ready"))
        XCTAssertEqual(NativeBridge.supportedMethods, Set([
            "host.ping", "host.getInfo", "host.notifyDataChanged", "navigation.openExternal",
            "appearance.setPreference", "location.current",
            "haptic.play",
            "healthkit.getStatus", "healthkit.requestAuthorization", "healthkit.syncNow",
            "healthkit.configureCredential", "healthkit.clearCredential",
            "healthkit.saveBodyMass", "healthkit.saveMenstrualFlow", "healthkit.deleteMenstrualFlow",
            "eventkit.getStatus", "eventkit.requestAccess", "eventkit.fetch",
            "eventkit.getItem", "eventkit.recover", "eventkit.save", "eventkit.delete",
            "notification.getStatus", "notification.requestAuthorization", "notification.schedule",
            "notification.cancel", "notification.listPending", "notification.openSettings"
        ]))
    }

    @MainActor
    func testHostKeyboardUsesAZeroHeightAccessory() {
        let webView = HostWebView(frame: .zero, configuration: WKWebViewConfiguration())
        XCTAssertEqual(webView.inputAccessoryView?.frame.height, 0)
    }

    func testHapticKindsStayAClosedBridgeVocabulary() {
        XCTAssertEqual(Set(HapticFeedbackKind.allCases.map(\.rawValue)), Set([
            "selection", "light", "medium", "success", "warning", "error"
        ]))
    }
}
