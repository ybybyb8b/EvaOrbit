import UIKit

enum LoadingThemeToken: String, CaseIterable {
    case background = "LoadingBackground"
    case primary = "LoadingPrimary"
    case accent = "LoadingAccent"
    case text = "LoadingText"
    case secondaryText = "LoadingSecondaryText"
    case buttonBackground = "LoadingButtonBackground"
    case buttonText = "LoadingButtonText"
}

enum NativeAppearanceMode: String {
    case system
    case light
    case dark

    var interfaceStyle: UIUserInterfaceStyle {
        switch self {
        case .system: return .unspecified
        case .light: return .light
        case .dark: return .dark
        }
    }
}

enum NativeLaunchArtworkStyle: String, Equatable {
    case classic, spectrum
}

enum NativeLoadingTheme {
    static let appearancePreferenceKey = "evaorbit.nativeAppearanceMode"
    private static let paletteKey = "evaorbit.launchPalettes.v1"
    private static let artworkKey = "evaorbit.launchArtwork.v1"

    static func artworkStyle(defaults: UserDefaults = .standard) -> NativeLaunchArtworkStyle {
        defaults.string(forKey: artworkKey).flatMap(NativeLaunchArtworkStyle.init(rawValue:)) ?? .classic
    }

    static func storeArtworkStyle(_ style: NativeLaunchArtworkStyle, defaults: UserDefaults = .standard) {
        defaults.set(style.rawValue, forKey: artworkKey)
    }

    static func store(_ value: Any, defaults: UserDefaults = .standard) -> Bool {
        guard let palettes = value as? [String: [String: String]],
              palettes.count == 2, LoadingThemePalette.resolve(palettes) != nil else { return false }
        defaults.set(palettes, forKey: paletteKey)
        return true
    }

    static func saved(defaults: UserDefaults = .standard) -> LoadingThemePalette? {
        guard let palettes = defaults.dictionary(forKey: paletteKey) as? [String: [String: String]] else { return nil }
        return LoadingThemePalette.resolve(palettes)
    }

    static var currentAppearanceMode: NativeAppearanceMode {
        get {
            guard let value = UserDefaults.standard.string(forKey: appearancePreferenceKey) else { return .system }
            return NativeAppearanceMode(rawValue: value) ?? .system
        }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: appearancePreferenceKey) }
    }
}

struct LoadingThemePalette {
    let loadingBackground: UIColor
    let loadingPrimary: UIColor
    let loadingAccent: UIColor
    let stars: UIColor
    let brightStar: UIColor
    let loadingText: UIColor
    let loadingSecondaryText: UIColor
    let loadingButtonBackground: UIColor
    let loadingButtonText: UIColor

    static func current(bundle: Bundle = .main) -> LoadingThemePalette {
        LoadingThemePalette(
            loadingBackground: color(.background, bundle: bundle),
            loadingPrimary: color(.primary, bundle: bundle),
            loadingAccent: color(.accent, bundle: bundle),
            stars: color(.primary, bundle: bundle),
            brightStar: color(.accent, bundle: bundle),
            loadingText: color(.text, bundle: bundle),
            loadingSecondaryText: color(.secondaryText, bundle: bundle),
            loadingButtonBackground: color(.buttonBackground, bundle: bundle),
            loadingButtonText: color(.buttonText, bundle: bundle)
        )
    }

    static func resolve(_ palettes: [String: [String: String]]) -> LoadingThemePalette? {
        guard let light = palettes["light"], let dark = palettes["dark"],
              light.count == 9, dark.count == 9 else { return nil }
        func rgb(_ value: String?) -> UIColor? {
            guard let value, value.utf8.count == 7, value.first == "#",
                  value.dropFirst().allSatisfy({ $0.isHexDigit }),
                  let number = UInt32(value.dropFirst(), radix: 16) else { return nil }
            return UIColor(red: CGFloat(number >> 16) / 255, green: CGFloat((number >> 8) & 255) / 255,
                           blue: CGFloat(number & 255) / 255, alpha: 1)
        }
        func dynamicColor(_ key: String) -> UIColor? {
            guard let day = rgb(light[key]), let night = rgb(dark[key]) else { return nil }
            return UIColor { traits in traits.userInterfaceStyle == .dark ? night : day }
        }
        guard let background = dynamicColor("launchBackground"), let orbit = dynamicColor("launchOrbit"),
              let planet = dynamicColor("launchPlanet"), let stars = dynamicColor("launchStars"),
              let brightStar = dynamicColor("launchBrightStar"), let text = dynamicColor("launchText"),
              let muted = dynamicColor("launchMuted"), let button = dynamicColor("launchButton"),
              let ink = dynamicColor("launchInk") else { return nil }
        return LoadingThemePalette(loadingBackground: background, loadingPrimary: orbit, loadingAccent: planet,
                                   stars: stars, brightStar: brightStar, loadingText: text,
                                   loadingSecondaryText: muted, loadingButtonBackground: button, loadingButtonText: ink)
    }

    private static func color(_ token: LoadingThemeToken, bundle: Bundle) -> UIColor {
        let name = token.rawValue
        guard let color = UIColor(named: name, in: bundle, compatibleWith: nil) else {
            preconditionFailure("Missing native loading theme color asset: \(name)")
        }
        return color
    }
}
