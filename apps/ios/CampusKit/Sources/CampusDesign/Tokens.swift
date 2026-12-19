import SwiftUI

// MARK: - Color helpers

public extension Color {
    /// Parse `#rrggbb` or `#rrggbbaa` (hex string, case-insensitive).
    init(hex: String, alpha: Double = 1) {
        let raw = hex.trimmingCharacters(in: CharacterSet(charactersIn: "# "))
        var value: UInt64 = 0
        Scanner(string: raw).scanHexInt64(&value)
        let r, g, b, a: Double
        switch raw.count {
        case 6:
            r = Double((value >> 16) & 0xFF) / 255
            g = Double((value >> 8) & 0xFF) / 255
            b = Double(value & 0xFF) / 255
            a = alpha
        case 8:
            r = Double((value >> 24) & 0xFF) / 255
            g = Double((value >> 16) & 0xFF) / 255
            b = Double((value >> 8) & 0xFF) / 255
            a = Double(value & 0xFF) / 255 * alpha
        default:
            r = 0; g = 0; b = 0; a = alpha
        }
        self.init(.sRGB, red: r, green: g, blue: b, opacity: a)
    }

    /// `rgba(r,g,b,a)` with 0–255 channels.
    static func rgba(_ r: Double, _ g: Double, _ b: Double, _ a: Double) -> Color {
        Color(.sRGB, red: r / 255, green: g / 255, blue: b / 255, opacity: a)
    }
}

// MARK: - Semantic color set (from kexiaomiao v0.3.8 tokens.css)

/// Every value is a verbatim translation of `Reference/kexiaomiao-tokens-v0.3.8.css`.
public struct ThemeColors: Equatable, Sendable {
    // 1. Brand / Iris
    public var iris: Color
    public var irisTop: Color
    public var irisPale: Color
    public var irisTint: Color

    // 2. Focus wash gradient
    public var washTop: Color
    public var washBottom: Color

    // 3. Surfaces
    public var ground: Color
    public var groundTop: Color
    public var page: Color
    public var card: Color
    public var chip: Color
    public var chipGround: Color
    public var hairline: Color
    public var outline: Color

    // 4. Text
    public var ink: Color
    public var body: Color
    public var grey: Color
    public var faint: Color
    public var slate: Color

    // 5. Content hues
    public var hueApricot: Color
    public var hueRose: Color
    public var hueBlue: Color
    public var hueIris: Color
    public var hueTeal: Color
    public var hueNeutral: Color

    // 6. Halo (app-authored suggestion cards only)
    public var haloIce: Color
    public var haloLilac: Color
    public var haloMist: Color

    // Compatibility aliases
    public var brand: Color { iris }
    public var brandInk: Color { isDark ? Color(hex: "#0f1018") : .white }
    public var muted: Color { grey }
    public var line: Color { hairline }
    public var tint: Color { irisTint }

    // Business status semantics (CONTRACT §3.0.1 — not kexiaomiao tokens)
    public var statusAvailable: Color
    public var statusCharging: Color
    public var statusFault: Color
    public var statusOffline: Color
    public var statusUnknown: Color

    // Status soft backgrounds (CONTRACT §3.3)
    public var statusAvailableSoft: Color
    public var statusChargingSoft: Color
    public var statusFaultSoft: Color
    public var statusOfflineSoft: Color
    public var statusUnknownSoft: Color
    public var statusAvailableText: Color
    public var statusChargingText: Color
    public var statusFaultText: Color

    public var isDark: Bool

    public static let light = ThemeColors(
        iris: Color(hex: "#5548d9"),
        irisTop: Color(hex: "#675ce4"),
        irisPale: Color(hex: "#a99cf0"),
        irisTint: Color.rgba(85, 72, 217, 0.10),
        washTop: Color(hex: "#524fd0"),
        washBottom: Color(hex: "#6f6ce0"),
        ground: Color(hex: "#f2f4f8"),
        groundTop: Color(hex: "#f5f6fa"),
        page: Color(hex: "#fdfcfd"),
        card: Color(hex: "#ffffff"),
        chip: Color(hex: "#eceaf0"),
        chipGround: Color(hex: "#e4e2ea"),
        hairline: Color(hex: "#e9e7ec"),
        outline: Color(hex: "#dddae3"),
        ink: Color(hex: "#111114"),
        body: Color(hex: "#1f1f24"),
        grey: Color(hex: "#8a8a92"),
        faint: Color(hex: "#b9b8c0"),
        slate: Color(hex: "#47465e"),
        hueApricot: Color(hex: "#f0a23a"),
        hueRose: Color(hex: "#ec6f78"),
        hueBlue: Color(hex: "#5c82c0"),
        hueIris: Color(hex: "#5548d9"),
        hueTeal: Color(hex: "#3fafb8"),
        hueNeutral: Color(hex: "#8e8e96"),
        haloIce: Color(hex: "#d6e8fb"),
        haloLilac: Color(hex: "#dcd5fb"),
        haloMist: Color(hex: "#e5ecfc"),
        statusAvailable: Color(hex: "#34c759"),
        statusCharging: Color(hex: "#ff9500"),
        statusFault: Color(hex: "#ff3b30"),
        statusOffline: Color(hex: "#8e8e93"),
        statusUnknown: Color(hex: "#aeaeb2"),
        statusAvailableSoft: Color.rgba(52, 199, 89, 0.12),
        statusChargingSoft: Color.rgba(255, 149, 0, 0.12),
        statusFaultSoft: Color.rgba(255, 59, 48, 0.12),
        statusOfflineSoft: Color.rgba(142, 142, 147, 0.14),
        statusUnknownSoft: Color.rgba(174, 174, 178, 0.14),
        statusAvailableText: Color(hex: "#248a3d"),
        statusChargingText: Color(hex: "#c93400"),
        statusFaultText: Color(hex: "#d70015"),
        isDark: false
    )

    public static let dark = ThemeColors(
        iris: Color(hex: "#8f85ff"),
        irisTop: Color(hex: "#9e95ff"),
        irisPale: Color(hex: "#b6aef8"),
        irisTint: Color.rgba(143, 133, 255, 0.16),
        washTop: Color(hex: "#373789"),
        washBottom: Color(hex: "#534da8"),
        ground: Color(hex: "#0e0d12"),
        groundTop: Color(hex: "#121118"),
        page: Color(hex: "#0e0d12"),
        card: Color(hex: "#1c1b22"),
        chip: Color(hex: "#272630"),
        chipGround: Color(hex: "#23222b"),
        hairline: Color.rgba(255, 255, 255, 0.08),
        outline: Color.rgba(255, 255, 255, 0.14),
        ink: Color(hex: "#f4f3f7"),
        body: Color(hex: "#d8d7e0"),
        grey: Color(hex: "#a3a2ac"),
        faint: Color(hex: "#686774"),
        slate: Color(hex: "#c9c7db"),
        hueApricot: Color(hex: "#f2b45a"),
        hueRose: Color(hex: "#f2838c"),
        hueBlue: Color(hex: "#7aa0db"),
        hueIris: Color(hex: "#9e95ff"),
        hueTeal: Color(hex: "#58c4cc"),
        hueNeutral: Color(hex: "#9897a4"),
        haloIce: Color(hex: "#d6e8fb"),
        haloLilac: Color(hex: "#dcd5fb"),
        haloMist: Color(hex: "#e5ecfc"),
        statusAvailable: Color(hex: "#34c759"),
        statusCharging: Color(hex: "#ff9500"),
        statusFault: Color(hex: "#ff3b30"),
        statusOffline: Color(hex: "#8e8e93"),
        statusUnknown: Color(hex: "#aeaeb2"),
        statusAvailableSoft: Color.rgba(52, 199, 89, 0.18),
        statusChargingSoft: Color.rgba(255, 149, 0, 0.18),
        statusFaultSoft: Color.rgba(255, 59, 48, 0.18),
        statusOfflineSoft: Color.rgba(142, 142, 147, 0.20),
        statusUnknownSoft: Color.rgba(174, 174, 178, 0.20),
        statusAvailableText: Color(hex: "#4cd964"),
        statusChargingText: Color(hex: "#ffa733"),
        statusFaultText: Color(hex: "#ff6961"),
        isDark: true
    )
}

// MARK: - Radius / Spacing / Size

public enum Radius {
    public static let thumb: CGFloat = 10
    public static let picture: CGFloat = 13
    public static let tile: CGFloat = 18
    public static let card: CGFloat = 20
    public static let suggestion: CGFloat = 22
    public static let sheet: CGFloat = 34
    public static let full: CGFloat = 9999
}

public enum Space {
    public static let side: CGFloat = 16
    public static let gap: CGFloat = 12
    public static let pad: CGFloat = 14
    public static let xs: CGFloat = 4
    public static let sm: CGFloat = 8
    public static let md: CGFloat = 12
    public static let lg: CGFloat = 16
    public static let xl: CGFloat = 24
    public static let control: CGFloat = 38
    public static let float: CGFloat = 56
}

// MARK: - Typography (DESIGN.md + app.css)

public enum Typescale {
    public static let heroFigure: CGFloat = 58
    public static let screenTitle: CGFloat = 31
    public static let sideFigure: CGFloat = 21
    public static let suggestion: CGFloat = 19
    public static let groupHead: CGFloat = 18
    public static let itemTitle: CGFloat = 17
    public static let cardTitle: CGFloat = 16.5
    public static let rowLabel: CGFloat = 16.5
    public static let body: CGFloat = 15
    public static let sectionLabel: CGFloat = 15
    public static let subtitle: CGFloat = 14
    public static let note: CGFloat = 13
    public static let micro: CGFloat = 11
}

public extension Font {
    static func campus(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .system(size: size, weight: weight, design: .default)
    }
}

// MARK: - Shadows (light only; dark uses `none` except controls)

public struct ShadowSpec: Sendable {
    public let color: Color
    public let radius: CGFloat
    public let x: CGFloat
    public let y: CGFloat
}

public enum Shadows {
    public static func card(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? nil : ShadowSpec(color: Color.rgba(58, 46, 92, 0.068), radius: 28, x: 0, y: 6)
    }
    public static func control(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? ShadowSpec(color: Color.rgba(0, 0, 0, 0.32), radius: 10, x: 0, y: 2)
                : ShadowSpec(color: Color.rgba(58, 46, 92, 0.10), radius: 14, x: 0, y: 3)
    }
    public static func tab(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? ShadowSpec(color: Color.rgba(0, 0, 0, 0.45), radius: 28, x: 0, y: 8)
                : ShadowSpec(color: Color.rgba(58, 46, 92, 0.11), radius: 28, x: 0, y: 6)
    }
    public static func wash(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? ShadowSpec(color: Color.rgba(0, 0, 0, 0.36), radius: 24, x: 0, y: 8)
                : ShadowSpec(color: Color.rgba(82, 79, 208, 0.28), radius: 28, x: 0, y: 8)
    }
    public static func iris(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? ShadowSpec(color: Color.rgba(94, 85, 214, 0.42), radius: 16, x: 0, y: 4)
                : ShadowSpec(color: Color.rgba(85, 72, 217, 0.34), radius: 16, x: 0, y: 4)
    }
    public static func sheet(_ t: ThemeColors) -> ShadowSpec? {
        t.isDark ? ShadowSpec(color: Color.rgba(0, 0, 0, 0.50), radius: 36, x: 0, y: -8)
                : ShadowSpec(color: Color.rgba(90, 62, 140, 0.14), radius: 44, x: 0, y: -6)
    }
}

// MARK: - Motion

/// Non-token component hues from kexiaomiao app.css / profile-system.css
/// (tab active label, profile icon gradients, hekehui pills, focus pulse dot).
/// Kept here so views never hard-code hex values.
public enum AccentColors {
    public static let tabActiveLight = Color(hex: "#4f46e5")
    public static let tabInactiveLight = Color(hex: "#646b7d")
    public static let tabActiveDark = Color(hex: "#f5f6fb")
    public static let tabInactiveDark = Color(hex: "#8c92a4")
    public static let focusPulseDot = Color(hex: "#8cf5be")
    public static let pfBlue = Color(hex: "#007aff")
    public static let pfGreen = Color(hex: "#28b956")
    public static let pfAmber = Color(hex: "#ff9500")
    public static let pfViolet = Color(hex: "#5856d6")
    public static let pfTeal = Color(hex: "#00a89d")
    public static let pfSky = Color(hex: "#0ea5e9")
    public static let pfPink = Color(hex: "#ff2d55")
    public static let docxPill = Color(hex: "#0284c7")
    public static let pdfPill = Color(hex: "#4f46e5")
    public static let aiPill = Color(hex: "#059669")
}

public enum Motion {
    /// tokens.css `--ik-spring`
    public static let spring = Animation.timingCurve(0.22, 1, 0.36, 1, duration: 0.34)
    /// tokens.css `--ik-press`
    public static let press = Animation.timingCurve(0.2, 0.9, 0.3, 1, duration: 0.18)
    public static let page = Animation.timingCurve(0.22, 1, 0.36, 1, duration: 0.22)
    public static let quick = Animation.timingCurve(0.22, 1, 0.36, 1, duration: 0.18)
    public static let slow = Animation.timingCurve(0.22, 1, 0.36, 1, duration: 0.42)
}

// MARK: - View helpers

public struct CardStyle: ViewModifier {
    let theme: ThemeColors
    let radius: CGFloat
    let padding: CGFloat

    public func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(theme.card)
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .modifier(ShadowModifier(spec: Shadows.card(theme)))
    }
}

public struct ShadowModifier: ViewModifier {
    let spec: ShadowSpec?
    public func body(content: Content) -> some View {
        if let spec {
            content.shadow(color: spec.color, radius: spec.radius, x: spec.x, y: spec.y)
        } else {
            content
        }
    }
}

public extension View {
    func cardStyle(_ theme: ThemeColors, radius: CGFloat = Radius.card, padding: CGFloat = 16) -> some View {
        modifier(CardStyle(theme: theme, radius: radius, padding: padding))
    }
    func shadowSpec(_ spec: ShadowSpec?) -> some View {
        modifier(ShadowModifier(spec: spec))
    }
}

// MARK: - Environment

private struct ThemeKey: EnvironmentKey {
    static let defaultValue: ThemeColors = .light
}

public extension EnvironmentValues {
    var theme: ThemeColors {
        get { self[ThemeKey.self] }
        set { self[ThemeKey.self] = newValue }
    }
}

public extension View {
    func campusTheme(_ colors: ThemeColors) -> some View {
        environment(\.theme, colors)
    }
}

// MARK: - Status helpers

public enum ConnectorStatusColor {
    public static func fill(_ status: String, _ t: ThemeColors) -> Color {
        switch status.uppercased() {
        case "AVAILABLE": return t.statusAvailable
        case "CHARGING": return t.statusCharging
        case "FAULT": return t.statusFault
        case "OFFLINE": return t.statusOffline
        default: return t.statusUnknown
        }
    }
    public static func soft(_ status: String, _ t: ThemeColors) -> Color {
        switch status.uppercased() {
        case "AVAILABLE": return t.statusAvailableSoft
        case "CHARGING": return t.statusChargingSoft
        case "FAULT": return t.statusFaultSoft
        case "OFFLINE": return t.statusOfflineSoft
        default: return t.statusUnknownSoft
        }
    }
    public static func text(_ status: String, _ t: ThemeColors) -> Color {
        switch status.uppercased() {
        case "AVAILABLE": return t.statusAvailableText
        case "CHARGING": return t.statusChargingText
        case "FAULT": return t.statusFaultText
        default: return t.grey
        }
    }
}
