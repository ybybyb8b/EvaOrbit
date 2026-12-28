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

    func testArtworkPreferenceDefaultsToClassicAndPersistsSeparately() throws {
        let suite = "NativeArtworkTests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        XCTAssertEqual(NativeLoadingTheme.artworkStyle(defaults: defaults), .classic)
        NativeLoadingTheme.storeArtworkStyle(.spectrum, defaults: defaults)
        let reopened = try XCTUnwrap(UserDefaults(suiteName: suite))
        XCTAssertEqual(NativeLoadingTheme.artworkStyle(defaults: reopened), .spectrum)
        XCTAssertFalse(NativeLoadingTheme.store(["light": ["launchOrbit": "invalid"]], defaults: reopened))
        XCTAssertEqual(NativeLoadingTheme.artworkStyle(defaults: reopened), .spectrum)
        NativeLoadingTheme.storeArtworkStyle(.classic, defaults: reopened)
        XCTAssertEqual(NativeLoadingTheme.artworkStyle(defaults: defaults), .classic)
    }

    @MainActor
    func testSpectrumArtworkUsesItsOwnWordmarkAndDoesNotHoldReadyLaunch() throws {
        let spectrum = LoadingOverlayView(launchStyle: .local, artworkStyle: .spectrum)
        let classic = LoadingOverlayView(launchStyle: .local, artworkStyle: .classic)
        func descendants(_ view: UIView) -> [UIView] {
            view.subviews + view.subviews.flatMap(descendants)
        }
        XCTAssertEqual(descendants(spectrum).compactMap { $0 as? SpectrumAsciiOrbitView }.count, 2)
        XCTAssertEqual(descendants(classic).compactMap { $0 as? OrbitArtworkView }.count, 2)
        let title = try XCTUnwrap(descendants(spectrum).compactMap { $0 as? SpectrumWordmarkLabel }.first)
        XCTAssertEqual(title.attributedText?.string, "EvaOrbit")
        XCTAssertEqual(Set(SpectrumWordmarkLabel.rows.map(\.count)), [53])
        let field = try XCTUnwrap(descendants(spectrum).compactMap { $0 as? SpectrumStarField }.first)
        XCTAssertTrue(field.accessibilityElementsHidden)
        XCTAssertFalse(descendants(classic).contains { $0 is SpectrumStarField || $0 is SpectrumWordmarkLabel })
        let orbit = try XCTUnwrap(descendants(spectrum).compactMap { $0 as? SpectrumAsciiOrbitView }.first { $0.onFrame != nil })
        orbit.prepareForIntro()
        XCTAssertEqual(title.reveal, 0)
        orbit.playIntro(reduceMotion: true)
        XCTAssertEqual(title.reveal, 1)
        for size in [CGSize(width: 320, height: 568), CGSize(width: 402, height: 874), CGSize(width: 812, height: 320)] {
            spectrum.frame = CGRect(origin: .zero, size: size)
            spectrum.layoutIfNeeded()
            XCTAssertTrue(field.frame.contains(title.convert(title.bounds, to: spectrum)))
            XCTAssertGreaterThan(title.bounds.height, 20)
            let brand = try XCTUnwrap(orbit.superview)
            XCTAssertTrue(field.frame.contains(brand.frame))
            let expectedCenterY = max(field.frame.midY - 32, field.frame.minY + 8 + brand.frame.height / 2)
            XCTAssertEqual(brand.frame.midY, expectedCenterY, accuracy: 0.5)
        }
        let font = try XCTUnwrap(title.attributedText?.attribute(.font, at: 0, effectiveRange: nil) as? UIFont)
        XCTAssertTrue(font.fontDescriptor.symbolicTraits.contains(.traitMonoSpace))
        var introComplete = false
        spectrum.playIntro { introComplete = true }
        XCTAssertTrue(introComplete)
        var dismissed = false
        spectrum.dismiss { dismissed = true }
        XCTAssertTrue(dismissed)
        XCTAssertTrue(spectrum.isHidden)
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
