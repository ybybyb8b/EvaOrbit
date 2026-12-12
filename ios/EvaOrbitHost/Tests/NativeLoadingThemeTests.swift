import UIKit
import XCTest
@testable import EvaOrbitHost

final class NativeLoadingThemeTests: XCTestCase {
    func testSavedLaunchPaletteSurvivesReopenAndRejectsPartialUpdates() throws {
        let suite = "NativeLoadingThemeTests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        XCTAssertNil(NativeLoadingTheme.saved(defaults: defaults))
        let keys = ["launchBackground", "launchOrbit", "launchPlanet", "launchStars", "launchBrightStar",
                    "launchText", "launchMuted", "launchButton", "launchInk"]
        var light = Dictionary(uniqueKeysWithValues: keys.map { ($0, "#112233") })
        let dark = Dictionary(uniqueKeysWithValues: keys.map { ($0, "#445566") })
        light["launchPlanet"] = "#FF0000"
        light["launchStars"] = "#00FF00"
        XCTAssertTrue(NativeLoadingTheme.store(["light": light, "dark": dark], defaults: defaults))
        XCTAssertFalse(NativeLoadingTheme.store(["light": light], defaults: defaults))
        for invalid in ["#fff", "#GGGGGG", "#1234567", "1234567", "#-12345"] {
            light["launchOrbit"] = invalid
            XCTAssertFalse(NativeLoadingTheme.store(["light": light, "dark": dark], defaults: defaults))
        }
        let reopened = try XCTUnwrap(UserDefaults(suiteName: suite))
        let palette = try XCTUnwrap(NativeLoadingTheme.saved(defaults: reopened))
        let day = UITraitCollection(userInterfaceStyle: .light)
        let night = UITraitCollection(userInterfaceStyle: .dark)
        XCTAssertEqual(palette.loadingAccent.resolvedColor(with: day), UIColor(red: 1, green: 0, blue: 0, alpha: 1))
        XCTAssertEqual(palette.stars.resolvedColor(with: day), UIColor(red: 0, green: 1, blue: 0, alpha: 1))
        XCTAssertNotEqual(palette.loadingPrimary.resolvedColor(with: day), palette.loadingPrimary.resolvedColor(with: night))
    }

    func testVintageLoadingColorsResolveInBothAppearances() {
        let names = LoadingThemeToken.allCases.map(\.rawValue)

        XCTAssertEqual(Set(names).count, LoadingThemeToken.allCases.count)
        XCTAssertEqual(names, [
            "LoadingBackground", "LoadingPrimary", "LoadingAccent", "LoadingText",
            "LoadingSecondaryText", "LoadingButtonBackground", "LoadingButtonText",
        ])
        for style in [UIUserInterfaceStyle.light, .dark] {
            let traits = UITraitCollection(userInterfaceStyle: style)
            for name in names {
                XCTAssertNotNil(UIColor(named: name, in: .main, compatibleWith: traits), "Missing semantic color asset \(name)")
            }
        }
    }

    func testAppearanceModesMapToExpectedInterfaceStyles() {
        XCTAssertEqual(NativeAppearanceMode.system.interfaceStyle, .unspecified)
        XCTAssertEqual(NativeAppearanceMode.light.interfaceStyle, .light)
        XCTAssertEqual(NativeAppearanceMode.dark.interfaceStyle, .dark)
    }

    func testLoadingCoreResolvesDistinctLightAndDarkArtwork() throws {
        let lightTraits = UITraitCollection(userInterfaceStyle: .light)
        let darkTraits = UITraitCollection(userInterfaceStyle: .dark)
        let lightImage = try XCTUnwrap(UIImage(named: "LoadingCore", in: .main, compatibleWith: lightTraits))
        let darkImage = try XCTUnwrap(UIImage(named: "LoadingCore", in: .main, compatibleWith: darkTraits))

        XCTAssertNotEqual(lightImage.pngData(), darkImage.pngData())
    }

    func testIntroTimingAllowsAnInterruptibleShortExit() {
        XCTAssertEqual(LoadingOverlayView.Timing.introDuration, 2.0)
        XCTAssertEqual(LoadingOverlayView.Timing.exitDuration, 0.20)
        XCTAssertLessThan(LoadingOverlayView.Timing.wordmarkDelay, LoadingOverlayView.Timing.introDuration)
    }
}
