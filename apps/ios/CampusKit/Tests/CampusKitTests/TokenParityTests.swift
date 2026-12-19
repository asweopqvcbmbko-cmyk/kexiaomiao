import Testing
import Foundation
import SwiftUI
#if canImport(AppKit)
import AppKit
#endif
@testable import CampusDesign

/// Verifies the Swift token table stays a verbatim translation of
/// kexiaomiao v0.3.8 `tokens.css` (the pinned reference copy in Fixtures).
@Suite("Design tokens — tokens.css parity")
struct TokenParityTests {

    private func cssText() throws -> String {
        let url = Bundle.module.url(forResource: "tokens", withExtension: "css", subdirectory: "Fixtures")
            ?? Bundle.module.url(forResource: "tokens", withExtension: "css")!
        return try String(contentsOf: url, encoding: .utf8)
    }

    private func block(_ css: String, selector: String) -> String {
        guard let start = css.range(of: selector) else { return "" }
        guard let end = css.range(of: "}", range: start.upperBound..<css.endIndex) else { return "" }
        return String(css[start.upperBound..<end.lowerBound])
    }

    private func hex(_ block: String, _ name: String) -> String? {
        guard let r = block.range(of: "--\(name):") else { return nil }
        let rest = block[r.upperBound...]
        let line = rest.prefix(while: { $0 != ";" })
        return line.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }

    private static func hexString(_ color: Color) -> String {
        // Compare through UIColor/NSColor-independent sRGB decomposition.
        #if canImport(UIKit)
        let c = UIColor(color)
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        c.getRed(&r, green: &g, blue: &b, alpha: &a)
        #else
        let ns = NSColor(color).usingColorSpace(.sRGB)!
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        ns.getRed(&r, green: &g, blue: &b, alpha: &a)
        #endif
        return String(format: "#%02x%02x%02x", Int(round(r * 255)), Int(round(g * 255)), Int(round(b * 255)))
    }

    @Test("light palette matches :root values in tokens.css")
    func lightPalette() throws {
        let root = block(try cssText(), selector: ":root")
        let t = ThemeColors.light
        let pairs: [(String, Color)] = [
            ("ik-iris", t.iris), ("ik-iris-top", t.irisTop), ("ik-iris-pale", t.irisPale),
            ("ik-wash-top", t.washTop), ("ik-wash-bottom", t.washBottom),
            ("ik-ground", t.ground), ("ik-ground-top", t.groundTop), ("ik-page", t.page),
            ("ik-card", t.card), ("ik-chip", t.chip), ("ik-chip-ground", t.chipGround),
            ("ik-hairline", t.hairline), ("ik-outline", t.outline),
            ("ik-ink", t.ink), ("ik-body", t.body), ("ik-grey", t.grey), ("ik-faint", t.faint), ("ik-slate", t.slate),
            ("ik-hue-apricot", t.hueApricot), ("ik-hue-rose", t.hueRose), ("ik-hue-blue", t.hueBlue),
            ("ik-hue-iris", t.hueIris), ("ik-hue-teal", t.hueTeal), ("ik-hue-neutral", t.hueNeutral),
            ("ik-halo-ice", t.haloIce), ("ik-halo-lilac", t.haloLilac), ("ik-halo-mist", t.haloMist)
        ]
        for (cssName, color) in pairs {
            guard let expected = hex(root, cssName) else {
                Issue.record("missing --\(cssName) in tokens.css")
                continue
            }
            #expect(Self.hexString(color) == expected, "--\(cssName)")
        }
    }

    @Test("dark palette matches [data-theme=\"dark\"] values in tokens.css")
    func darkPalette() throws {
        let dark = block(try cssText(), selector: "[data-theme=\"dark\"]")
        let t = ThemeColors.dark
        let pairs: [(String, Color)] = [
            ("ik-iris", t.iris), ("ik-iris-top", t.irisTop), ("ik-iris-pale", t.irisPale),
            ("ik-wash-top", t.washTop), ("ik-wash-bottom", t.washBottom),
            ("ik-ground", t.ground), ("ik-card", t.card), ("ik-chip", t.chip),
            ("ik-ink", t.ink), ("ik-body", t.body), ("ik-grey", t.grey), ("ik-faint", t.faint), ("ik-slate", t.slate),
            ("ik-hue-apricot", t.hueApricot), ("ik-hue-rose", t.hueRose), ("ik-hue-blue", t.hueBlue),
            ("ik-hue-iris", t.hueIris), ("ik-hue-teal", t.hueTeal), ("ik-hue-neutral", t.hueNeutral)
        ]
        for (cssName, color) in pairs {
            guard let expected = hex(dark, cssName) else {
                Issue.record("missing dark --\(cssName) in tokens.css")
                continue
            }
            #expect(Self.hexString(color) == expected, "dark --\(cssName)")
        }
    }

    @Test("status colors follow CONTRACT §3.0.1 exactly")
    func statusColors() {
        let t = ThemeColors.light
        #expect(Self.hexString(t.statusAvailable) == "#34c759")
        #expect(Self.hexString(t.statusCharging) == "#ff9500")
        #expect(Self.hexString(t.statusFault) == "#ff3b30")
        #expect(Self.hexString(t.statusOffline) == "#8e8e93")
        #expect(Self.hexString(t.statusUnknown) == "#aeaeb2")
    }

    @Test("all 41 kexiaomiao icon paths are present and non-empty")
    func iconTable() {
        for name in CampusIconName.allCases {
            #expect(!CampusIcons.pathData(name).isEmpty, "\(name)")
        }
        #expect(CampusIconName.allCases.count == 41)
    }
}
