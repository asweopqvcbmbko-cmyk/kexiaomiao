import SwiftUI

// MARK: - SVG path parser (subset used by kexiaomiao icons.tsx)

/// Parses an SVG path `d` string in a 0–24 viewBox into a SwiftUI `Path`.
/// Supports M/L/H/V/C/S/Q/T/A/Z (absolute + relative), matching the kexiaomiao icon set.
public struct SVGPathData: Sendable {
    public let d: String
    public init(_ d: String) { self.d = d }

    public func path(in size: CGSize) -> Path {
        var p = Path()
        let scale = min(size.width, size.height) / 24
        let sx = (size.width - 24 * scale) / 2
        let sy = (size.height - 24 * scale) / 2
        func X(_ v: CGFloat) -> CGFloat { sx + v * scale }
        func Y(_ v: CGFloat) -> CGFloat { sy + v * scale }

        let tokens = SVGPathData.tokenize(d)
        var i = 0
        var cx: CGFloat = 0, cy: CGFloat = 0
        var startX: CGFloat = 0, startY: CGFloat = 0
        var lastCtrlX: CGFloat = 0, lastCtrlY: CGFloat = 0
        var prevCubic = false, prevQuad = false
        var lastCmd: Character = " "

        func skipSep() { while i < tokens.count, case .sep = tokens[i] { i += 1 } }
        func nextNum() -> CGFloat? {
            skipSep()
            guard i < tokens.count, case .num(let v) = tokens[i] else { return nil }
            i += 1
            return CGFloat(v)
        }
        func peekNum() -> Bool {
            var j = i
            while j < tokens.count, case .sep = tokens[j] { j += 1 }
            if j < tokens.count, case .num = tokens[j] { return true }
            return false
        }
        func peekCmd() -> Character? {
            var j = i
            while j < tokens.count, case .sep = tokens[j] { j += 1 }
            if j < tokens.count, case .cmd(let c) = tokens[j] { return c }
            return nil
        }

        func addArc(_ rxIn: CGFloat, _ ryIn: CGFloat, _ rotationDeg: CGFloat,
                    _ largeArc: Bool, _ sweep: Bool, _ ex: CGFloat, _ ey: CGFloat) {
            let x1 = cx, y1 = cy, x2 = ex, y2 = ey
            var rx = abs(rxIn), ry = abs(ryIn)
            if rx == 0 || ry == 0 || (x1 == x2 && y1 == y2) {
                p.addLine(to: CGPoint(x: X(x2), y: Y(y2)))
                return
            }
            let phi = rotationDeg * .pi / 180
            let cosPhi = cos(phi), sinPhi = sin(phi)
            let dx2 = (x1 - x2) / 2, dy2 = (y1 - y2) / 2
            let x1p = cosPhi * dx2 + sinPhi * dy2
            let y1p = -sinPhi * dx2 + cosPhi * dy2
            let lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
            if lambda > 1 {
                let s = sqrt(lambda)
                rx *= s; ry *= s
            }
            let rx2 = rx * rx, ry2 = ry * ry
            let x1p2 = x1p * x1p, y1p2 = y1p * y1p
            let numerator = max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2)
            let denominator = rx2 * y1p2 + ry2 * x1p2
            let coef = (largeArc != sweep ? 1.0 : -1.0) * (denominator == 0 ? 0 : sqrt(numerator / denominator))
            let cxp = coef * (rx * y1p / ry)
            let cyp = coef * (-ry * x1p / rx)
            let centerX = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2
            let centerY = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2

            func angle(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
                let dot = ux * vx + uy * vy
                let len = sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))
                var a = acos(max(-1, min(1, dot / max(len, 1e-9))))
                if ux * vy - uy * vx < 0 { a = -a }
                return a
            }
            let ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry
            let vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry
            let theta1 = angle(1, 0, ux, uy)
            var delta = angle(ux, uy, vx, vy)
            if !sweep && delta > 0 { delta -= 2 * .pi }
            if sweep && delta < 0 { delta += 2 * .pi }

            let segments = max(1, Int(ceil(abs(delta) / (.pi / 2))))
            let step = delta / CGFloat(segments)
            let k = 4.0 / 3.0 * tan(step / 4)
            var t = theta1
            for _ in 0..<segments {
                let cos1 = cos(t), sin1 = sin(t)
                let cos2 = cos(t + step), sin2 = sin(t + step)
                let e1x = rx * cos1, e1y = ry * sin1
                let e2x = rx * cos2, e2y = ry * sin2
                let c1x = e1x - k * rx * sin1
                let c1y = e1y + k * ry * cos1
                let c2x = e2x + k * rx * sin2
                let c2y = e2y - k * ry * cos2
                func tx(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
                    CGPoint(x: X(centerX + cosPhi * x - sinPhi * y),
                            y: Y(centerY + sinPhi * x + cosPhi * y))
                }
                p.addCurve(to: tx(e2x, e2y), control1: tx(c1x, c1y), control2: tx(c2x, c2y))
                t += step
            }
        }

        skipSep()
        guard i < tokens.count, case .cmd(let first) = tokens[i] else {
            return p
        }
        i += 1
        var cmd = first
        lastCmd = first

        while true {
            let rel = cmd.isLowercase
            switch cmd.uppercased() {
            case "M":
                guard let x0 = nextNum(), let y0 = nextNum() else { break }
                let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                p.move(to: CGPoint(x: X(x), y: Y(y)))
                cx = x; cy = y; startX = x; startY = y
                while peekNum() {
                    guard let lx0 = nextNum(), let ly0 = nextNum() else { break }
                    let lx = rel ? cx + lx0 : lx0, ly = rel ? cy + ly0 : ly0
                    p.addLine(to: CGPoint(x: X(lx), y: Y(ly)))
                    cx = lx; cy = ly
                }
                prevCubic = false; prevQuad = false
            case "L":
                while peekNum() {
                    guard let x0 = nextNum(), let y0 = nextNum() else { break }
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    p.addLine(to: CGPoint(x: X(x), y: Y(y)))
                    cx = x; cy = y
                }
                prevCubic = false; prevQuad = false
            case "H":
                while peekNum() {
                    guard let x0 = nextNum() else { break }
                    let x = rel ? cx + x0 : x0
                    p.addLine(to: CGPoint(x: X(x), y: Y(cy)))
                    cx = x
                }
                prevCubic = false; prevQuad = false
            case "V":
                while peekNum() {
                    guard let y0 = nextNum() else { break }
                    let y = rel ? cy + y0 : y0
                    p.addLine(to: CGPoint(x: X(cx), y: Y(y)))
                    cy = y
                }
                prevCubic = false; prevQuad = false
            case "C":
                while peekNum() {
                    guard let c1x0 = nextNum(), let c1y0 = nextNum(),
                          let c2x0 = nextNum(), let c2y0 = nextNum(),
                          let x0 = nextNum(), let y0 = nextNum() else { break }
                    let c1x = rel ? cx + c1x0 : c1x0, c1y = rel ? cy + c1y0 : c1y0
                    let c2x = rel ? cx + c2x0 : c2x0, c2y = rel ? cy + c2y0 : c2y0
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    p.addCurve(to: CGPoint(x: X(x), y: Y(y)),
                               control1: CGPoint(x: X(c1x), y: Y(c1y)),
                               control2: CGPoint(x: X(c2x), y: Y(c2y)))
                    lastCtrlX = c2x; lastCtrlY = c2y
                    cx = x; cy = y
                }
                prevCubic = true; prevQuad = false
            case "S":
                while peekNum() {
                    let c1x = prevCubic ? 2 * cx - lastCtrlX : cx
                    let c1y = prevCubic ? 2 * cy - lastCtrlY : cy
                    guard let c2x0 = nextNum(), let c2y0 = nextNum(),
                          let x0 = nextNum(), let y0 = nextNum() else { break }
                    let c2x = rel ? cx + c2x0 : c2x0, c2y = rel ? cy + c2y0 : c2y0
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    p.addCurve(to: CGPoint(x: X(x), y: Y(y)),
                               control1: CGPoint(x: X(c1x), y: Y(c1y)),
                               control2: CGPoint(x: X(c2x), y: Y(c2y)))
                    lastCtrlX = c2x; lastCtrlY = c2y
                    cx = x; cy = y
                }
                prevCubic = true; prevQuad = false
            case "Q":
                while peekNum() {
                    guard let qx0 = nextNum(), let qy0 = nextNum(),
                          let x0 = nextNum(), let y0 = nextNum() else { break }
                    let qx = rel ? cx + qx0 : qx0, qy = rel ? cy + qy0 : qy0
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    p.addQuadCurve(to: CGPoint(x: X(x), y: Y(y)), control: CGPoint(x: X(qx), y: Y(qy)))
                    lastCtrlX = qx; lastCtrlY = qy
                    cx = x; cy = y
                }
                prevQuad = true; prevCubic = false
            case "T":
                while peekNum() {
                    let qx = prevQuad ? 2 * cx - lastCtrlX : cx
                    let qy = prevQuad ? 2 * cy - lastCtrlY : cy
                    guard let x0 = nextNum(), let y0 = nextNum() else { break }
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    p.addQuadCurve(to: CGPoint(x: X(x), y: Y(y)), control: CGPoint(x: X(qx), y: Y(qy)))
                    lastCtrlX = qx; lastCtrlY = qy
                    cx = x; cy = y
                }
                prevQuad = true; prevCubic = false
            case "A":
                while peekNum() {
                    guard let rx = nextNum(), let ry = nextNum(), let rot = nextNum(),
                          let fa = nextNum(), let fs = nextNum(),
                          let x0 = nextNum(), let y0 = nextNum() else { break }
                    let x = rel ? cx + x0 : x0, y = rel ? cy + y0 : y0
                    addArc(rx, ry, rot, fa != 0, fs != 0, x, y)
                    cx = x; cy = y
                }
                prevCubic = false; prevQuad = false
            case "Z":
                p.closeSubpath()
                cx = startX; cy = startY
                prevCubic = false; prevQuad = false
            default:
                break
            }

            skipSep()
            if i >= tokens.count { break }
            if let c = peekCmd() {
                i += 1
                cmd = c
                lastCmd = c
            } else if peekNum() {
                cmd = lastCmd
            } else {
                break
            }
        }
        return p
    }

    enum Tok: Sendable {
        case cmd(Character)
        case num(Double)
        case sep
    }

    static func tokenize(_ data: String) -> [Tok] {
        var out: [Tok] = []
        out.reserveCapacity(data.count)
        let chars = Array(data)
        var i = 0
        while i < chars.count {
            let ch = chars[i]
            if ch.isWhitespace || ch == "," {
                out.append(.sep); i += 1
            } else if ch.isLetter {
                out.append(.cmd(ch)); i += 1
            } else if ch == "-" || ch == "+" || ch.isNumber || ch == "." {
                let start = i
                if ch == "-" || ch == "+" { i += 1 }
                var seenDot = false, seenExp = false
                while i < chars.count {
                    let d = chars[i]
                    if d.isNumber { i += 1 }
                    else if d == "." && !seenDot && !seenExp { seenDot = true; i += 1 }
                    else if (d == "e" || d == "E") && !seenExp { seenExp = true; i += 1 }
                    else if (d == "-" || d == "+") && seenExp && (chars[i - 1] == "e" || chars[i - 1] == "E") { i += 1 }
                    else { break }
                }
                let txt = String(chars[start..<i])
                out.append(.num(Double(txt) ?? 0))
            } else {
                i += 1
            }
        }
        return out
    }
}

// MARK: - Icon name + path table (verbatim from kexiaomiao icons.tsx)

public enum CampusIconName: String, CaseIterable, Sendable {
    case home, calendar, task, user, bell, search, settings, github, shield, external
    case download, logout, refresh, arrow, left, pin, clock, check, close, bolt
    case card, air, book, grid, moon, sun, monitor, info, storage, cap
    case warning, cat, sync, map, sparkles, heart, chat, copy, folder, qr, chevronUp
}

public enum CampusIcons {
    /// Stroke width from icons.tsx (`strokeWidth="1.9"`).
    public static let strokeWidth: CGFloat = 1.9

    /// Path data is copied verbatim from `harmony/ref-kexiaomiao/apps/web/src/icons.tsx` (MIT).
    public static func pathData(_ name: CampusIconName) -> String {
        switch name {
        case .home: return "m3 10 9-7 9 7v10h-6v-6H9v6H3z"
        case .calendar: return "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M9 10v11M15 10v11"
        case .task: return "m4 6 2 2 4-4M13 6h7M4 13h5M13 13h7M4 20h5M13 20h7"
        case .user: return "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2"
        case .bell: return "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"
        case .search: return "M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5l-5-5"
        case .settings: return "M9.4 3.2h5.2l.6 2.5 2 .9 2.3-1 2.6 4.5-1.9 1.7v.4l1.9 1.7-2.6 4.5-2.3-1-2 .9-.6 2.5H9.4l-.6-2.5-2-.9-2.3 1-2.6-4.5 1.9-1.7v-.4l-1.9-1.7 2.6-4.5 2.3 1 2-.9zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
        case .github: return "M9 19c-4 1.3-4-2-6-2.5m12 5v-3.4a3 3 0 0 0-.8-2.3c2.7-.3 5.5-1.3 5.5-6a4.7 4.7 0 0 0-1.3-3.3 4.4 4.4 0 0 0-.1-3.3s-1-.3-3.4 1.3a13 13 0 0 0-6.4 0C6.1 2.9 5 3.2 5 3.2a4.4 4.4 0 0 0-.1 3.3 4.7 4.7 0 0 0-1.3 3.3c0 4.7 2.8 5.7 5.5 6a3 3 0 0 0-.8 2.3v3.4"
        case .shield: return "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-3-10 2 2 4-4"
        case .external: return "M8 16 18 6M10 6h8v8"
        case .download: return "M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
        case .logout: return "M11 4H5v16h6m3-12 4 4-4 4m-5-4h10"
        case .refresh: return "M20 7v-4l-3 3a8 8 0 1 0 3 8M20 7h-5"
        case .arrow: return "m9 5 7 7-7 7"
        case .left: return "m15 5-7 7 7 7"
        case .pin: return "M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 0 1 14 0ZM14 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"
        case .clock: return "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2"
        case .check: return "m4.5 13.5 4 4L19.5 6.5"
        case .close: return "m6 6 12 12M6 18 18 6"
        case .bolt: return "m13 2-9 12h7l-1 8 10-13h-7z"
        case .card: return "M3 5h18v14H3zM3 10h18M6 15h4"
        case .air: return "M3 4h18v12H3zM7 20v-1M12 22v-3M17 20v-1M6 12h12"
        case .book: return "M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"
        case .grid: return "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"
        case .moon: return "M21 13a9 9 0 0 1-10-10A9 9 0 1 0 21 13Z"
        case .sun: return "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1"
        case .monitor: return "M3 3h18v14H3zM8 21h8M12 17v4"
        case .info: return "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6M12 7v1"
        case .storage: return "M3 6c0-5 18-5 18 0s-18 5-18 0Zm0 0v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0"
        case .cap: return "m2 9 10-6 10 6-10 6zM6 12v6q6 5 12 0v-6M22 9v8"
        case .warning: return "m12 3 10 18H2zM12 9v5M12 17v1"
        case .cat: return "M4 9 3 3l6 3h6l6-3-1 6q5 12-8 12T4 9ZM8 12v1M16 12v1m-6 3 2 1 2-1"
        case .sync: return "m4 8 4-4M4 8h5M4 8a8 8 0 0 1 15-2m1 10-4 4m4-4h-5m5 0a8 8 0 0 1-15 2"
        case .map: return "M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20"
        case .sparkles: return "M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7zM18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"
        case .heart: return "M12 20.5S4 15.2 4 9.5A4.5 4.5 0 0 1 12 6.8 4.5 4.5 0 0 1 20 9.5c0 5.7-8 11-8 11Z"
        case .chat: return "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"
        case .copy: return "M9 9h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"
        case .folder: return "M3 7a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
        case .qr: return "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v6h-6v-2h4z"
        case .chevronUp: return "m6 15 6-6 6 6"
        }
    }
}

/// A stroked icon rendered from the kexiaomiao SVG path table.
public struct CampusIcon: View {
    public let name: CampusIconName
    public var size: CGFloat
    public var color: Color
    public var lineWidth: CGFloat

    public init(_ name: CampusIconName, size: CGFloat = 18, color: Color = .primary, lineWidth: CGFloat = CampusIcons.strokeWidth) {
        self.name = name
        self.size = size
        self.color = color
        self.lineWidth = lineWidth
    }

    public var body: some View {
        SVGPathShape(d: CampusIcons.pathData(name))
            .stroke(color, style: StrokeStyle(lineWidth: lineWidth * (size / 24), lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

public struct SVGPathShape: Shape {
    public let d: String
    public init(d: String) { self.d = d }
    public func path(in rect: CGRect) -> Path {
        SVGPathData(d).path(in: rect.size)
    }
}

// MARK: - App icon asset

public enum CampusBrand {
    /// kexiaomiao app icon (MIT), bundled by the app target.
    public static let appIconName = "AppIcon"
}
