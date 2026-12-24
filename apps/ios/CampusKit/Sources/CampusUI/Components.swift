import SwiftUI
import CampusDesign
import CampusCore

// MARK: - Page header (kexiaomiao sticky fade header with glass icon buttons)

public struct CampusHeader: View {
    @Environment(\.theme) private var theme
    public let title: String
    public var sub: String?
    public var subAbove: Bool
    public var onBack: (() -> Void)?
    public var onRefresh: (() -> Void)?
    public var refreshing: Bool
    @ViewBuilder public var extra: () -> AnyView

    public init(title: String, sub: String? = nil, subAbove: Bool = false,
                onBack: (() -> Void)? = nil, onRefresh: (() -> Void)? = nil,
                refreshing: Bool = false, @ViewBuilder extra: @escaping () -> AnyView = { AnyView(EmptyView()) }) {
        self.title = title
        self.sub = sub
        self.subAbove = subAbove
        self.onBack = onBack
        self.onRefresh = onRefresh
        self.refreshing = refreshing
        self.extra = extra
    }

    public var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if let onBack {
                HeaderIconButton(icon: .left, label: "返回", action: onBack)
            }
            VStack(alignment: .leading, spacing: 2) {
                if subAbove, let sub {
                    Text(sub).font(.campus(13.5, .semibold)).foregroundStyle(theme.grey)
                        .lineLimit(1)
                }
                Text(title)
                    .font(.campus(subAbove ? 33 : 22, .bold))
                    .foregroundStyle(theme.ink)
                    .lineLimit(1)
                if !subAbove, let sub {
                    Text(sub).font(.campus(13.5)).foregroundStyle(theme.slate.opacity(0.81))
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            HStack(spacing: 8) {
                extra()
                if let onRefresh {
                    HeaderIconButton(icon: .refresh, label: refreshing ? "正在刷新" : "刷新数据", spinning: refreshing, action: onRefresh)
                }
            }
        }
        .padding(.top, 9)
        .padding(.bottom, 9)
    }
}

extension View {
    func campusPinnedHeader<Header: View>(top: CGFloat = 8, bottom: CGFloat = 12, visible: Bool = true,
                                          @ViewBuilder header: () -> Header) -> some View {
        modifier(CampusPinnedHeader(top: top, bottom: bottom, visible: visible, header: header()))
    }
}

private struct CampusPinnedHeader<Header: View>: ViewModifier {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    let top: CGFloat
    let bottom: CGFloat
    let visible: Bool
    let header: Header

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .top, spacing: 0) {
            if visible {
                header
                    .padding(.horizontal, 16)
                    .padding(.top, top)
                    .background {
                        theme.ground.ignoresSafeArea(edges: .top)
                            .allowsHitTesting(false)
                    }
                    .padding(.bottom, bottom)
                    .background(alignment: .bottom) {
                        LinearGradient(colors: [theme.ground, theme.ground.opacity(reduceTransparency ? 1 : 0)],
                                       startPoint: .top, endPoint: .bottom)
                            .frame(height: bottom)
                            .allowsHitTesting(false)
                    }
            }
        }
    }
}

public struct HeaderIconButton: View {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    static let diameter: CGFloat = 42
    public let icon: CampusIconName
    public let label: String
    public var spinning: Bool = false
    public let action: () -> Void

    public init(icon: CampusIconName, label: String, spinning: Bool = false, action: @escaping () -> Void) {
        self.icon = icon
        self.label = label
        self.spinning = spinning
        self.action = action
    }

    public var body: some View {
        Button(action: action) {
            CampusIcon(icon, size: 21, color: theme.ink, lineWidth: 2)
                .rotationEffect(.degrees(spinning && !reduceMotion ? 360 : 0))
                .animation(reduceMotion ? nil : spinning ? .linear(duration: 0.8).repeatForever(autoreverses: false) : .default,
                           value: spinning)
                .frame(width: Self.diameter, height: Self.diameter)
                .modifier(CampusGlassButtonSurface())
        }
        .buttonStyle(PressScaleButtonStyle(scale: 0.93))
        .accessibilityLabel(label)
    }
}

struct CampusGlassButtonSurface: ViewModifier {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @AppStorage("campus.appearance.refraction") private var refraction = true
    var prominent = false

    @ViewBuilder func body(content: Content) -> some View {
        if refraction && !reduceTransparency {
            content.background { glass }.contentShape(Capsule())
        } else {
            content.background(prominent ? theme.iris : theme.card, in: Capsule())
                .shadowSpec(Shadows.control(theme)).contentShape(Capsule())
        }
    }

    private var glass: some View {
        let cap = Capsule()
        let shade = Color(hex: prominent ? "#262d8d" : theme.isDark ? "#11121f" : "#525a6e")
        return cap.fill(.linearGradient(stops: [
            .init(color: shade.opacity(theme.isDark ? 0.68 : 0.23), location: 0),
            .init(color: shade.opacity(theme.isDark ? 0.38 : 0.12), location: 0.31),
            .init(color: theme.card.opacity(theme.isDark ? 0.14 : 0.22), location: 0.58),
            .init(color: .white.opacity(theme.isDark ? 0.19 : 0.77), location: 1)
        ], startPoint: .topLeading, endPoint: .bottomTrailing))
        .background {
            if prominent {
                cap.fill(theme.irisGradient)
            } else if #available(iOS 26.0, macOS 26.0, *) {
                cap.fill(.clear).glassEffect(.regular.interactive(), in: .capsule)
            } else {
                cap.fill(.regularMaterial)
            }
        }
        .overlay {
            cap.strokeBorder(shade.opacity(theme.isDark ? 0.39 : 0.23), lineWidth: 2)
                .blur(radius: 1.5)
                .clipShape(cap)
        }
        .overlay {
            cap.strokeBorder(.linearGradient(colors: [
                .white.opacity(theme.isDark ? 0.17 : 0.67),
                .white.opacity(theme.isDark ? 0.05 : 0.33),
                .white.opacity(theme.isDark ? 0.46 : 0.96)
            ], startPoint: .topLeading, endPoint: .bottom), lineWidth: 1.2)
        }
        .shadow(color: .black.opacity(theme.isDark ? 0.29 : 0.12), radius: 7, x: 0, y: 6)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

struct CampusGlassAction: View {
    @Environment(\.theme) private var theme
    let title: String
    var icon: CampusIconName?
    var prominent = false
    var fullWidth = false
    let action: () -> Void

    init(_ title: String, icon: CampusIconName? = nil, prominent: Bool = false,
         fullWidth: Bool = false, action: @escaping () -> Void) {
        self.title = title
        self.icon = icon
        self.prominent = prominent
        self.fullWidth = fullWidth
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 7) {
                if let icon { CampusIcon(icon, size: 17, color: prominent ? .white : theme.ink) }
                Text(title).font(.campus(13.5, .semibold))
                    .foregroundStyle(prominent ? .white : theme.ink)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 14).padding(.vertical, 7)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: 40)
            .modifier(CampusGlassButtonSurface(prominent: prominent))
        }
        .buttonStyle(PressScaleButtonStyle())
    }
}

struct CampusSettingLabel: View {
    @Environment(\.theme) private var theme
    let title: String
    var detail: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.campus(14.5, .semibold)).foregroundStyle(theme.ink)
            if let detail {
                Text(detail).font(.campus(12.5)).foregroundStyle(theme.grey).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

struct CampusChipFlow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let row = arrange(subviews, width: proposal.width ?? .infinity)
        return CGSize(width: row.width, height: row.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let row = arrange(subviews, width: bounds.width)
        for (subview, frame) in zip(subviews, row.frames) {
            subview.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                          anchor: .topLeading, proposal: ProposedViewSize(frame.size))
        }
    }

    private func arrange(_ subviews: Subviews, width: CGFloat) -> (width: CGFloat, height: CGFloat, frames: [CGRect]) {
        var x: CGFloat = 0, y: CGFloat = 0, tallest: CGFloat = 0, widest: CGFloat = 0
        var frames: [CGRect] = []
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width {
                x = 0
                y += tallest + spacing
                tallest = 0
            }
            frames.append(CGRect(x: x, y: y, width: min(size.width, width), height: size.height))
            widest = max(widest, x + min(size.width, width))
            x += size.width + spacing
            tallest = max(tallest, size.height)
        }
        return (widest, y + tallest, frames)
    }
}

public struct PressScaleButtonStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public var scale: CGFloat = 0.97
    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? scale : 1)
            .animation(reduceMotion ? nil : Motion.press, value: configuration.isPressed)
    }
}

// MARK: - Section header

public struct SectionRow: View {
    @Environment(\.theme) private var theme
    public let label: String
    public var link: String?
    public var onLink: (() -> Void)?
    public init(_ label: String, link: String? = nil, onLink: (() -> Void)? = nil) {
        self.label = label
        self.link = link
        self.onLink = onLink
    }
    public var body: some View {
        HStack {
            Text(label).font(.campus(15, .semibold)).foregroundStyle(theme.grey)
            Spacer()
            if let link, let onLink {
                Button(action: onLink) {
                    HStack(spacing: 2) {
                        Text(link).font(.campus(13, .medium)).foregroundStyle(theme.grey)
                        CampusIcon(.arrow, size: 14, color: theme.faint)
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 6)
        .padding(.top, 6)
    }
}

// MARK: - Card surface

public struct SurfaceCard<Content: View>: View {
    @Environment(\.theme) private var theme
    public var radius: CGFloat = Radius.card
    public var padding: CGFloat = 16
    let content: Content
    public init(radius: CGFloat = Radius.card, padding: CGFloat = 16, @ViewBuilder content: () -> Content) {
        self.radius = radius
        self.padding = padding
        self.content = content()
    }
    public var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(theme.card)
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .shadowSpec(Shadows.card(theme))
    }
}

// MARK: - Chips

public struct ChipLabel: View {
    @Environment(\.theme) private var theme
    public let text: String
    public var selected: Bool
    public var icon: CampusIconName?
    public var count: Int?
    public var dotColor: Color?
    public var tint: Color?

    public init(_ text: String, selected: Bool = false, icon: CampusIconName? = nil,
                count: Int? = nil, dotColor: Color? = nil, tint: Color? = nil) {
        self.text = text
        self.selected = selected
        self.icon = icon
        self.count = count
        self.dotColor = dotColor
        self.tint = tint
    }

    public var body: some View {
        HStack(spacing: 5) {
            if let icon {
                CampusIcon(icon, size: 13, color: selected ? .white : (tint ?? theme.grey))
            }
            if let dotColor {
                Circle().fill(dotColor).frame(width: 6, height: 6)
            }
            Text(text).font(.campus(13, selected ? .semibold : .regular))
                .foregroundStyle(selected ? Color.white : (tint ?? theme.grey))
            if let count, count > 0 {
                Text("\(count)").font(.campus(10, .bold))
                    .foregroundStyle(selected ? theme.ink : .white)
                    .padding(.horizontal, 4).padding(.vertical, 1)
                    .background(selected ? theme.card : (tint ?? theme.statusCharging).opacity(0.18), in: Capsule())
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 6)
        .background(selected ? (tint ?? theme.iris) : theme.card, in: Capsule())
        .overlay(Capsule().stroke(selected ? Color.clear : theme.hairline, lineWidth: 1))
    }
}

// MARK: - Segmented control

public struct CampusSegmented<Value: Hashable>: View {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public let options: [(value: Value, label: String)]
    @Binding public var selection: Value
    public var compact: Bool
    private let liquid: Bool

    public init(options: [(value: Value, label: String)], selection: Binding<Value>, compact: Bool = true, liquid: Bool = false) {
        self.options = options
        self._selection = selection
        self.compact = compact
        self.liquid = liquid
    }

    public var body: some View {
        if liquid {
            LiquidSelector(options: options.map(\.value), selection: selection, style: .segmented,
                           height: compact ? 32 : 36, supportsRefraction: true, onSelect: { selection = $0 }) { value, _ in
                Text(options.first { $0.value == value }?.label ?? "")
                    .font(.campus(compact ? 14.5 : 16, .medium))
                    .foregroundStyle(theme.ink)
                    .lineLimit(1).minimumScaleFactor(0.75)
                    .padding(.horizontal, 4)
            }
        } else {
            HStack(spacing: 2) {
                ForEach(options, id: \.value) { option in
                    let active = option.value == selection
                    Button {
                        withAnimation(reduceMotion ? nil : Motion.quick) { selection = option.value }
                    } label: {
                        Text(option.label)
                            .font(.campus(compact ? 12.5 : 13.5, active ? .semibold : .medium))
                            .foregroundStyle(active ? theme.ink : theme.grey)
                            .lineLimit(1).minimumScaleFactor(0.8)
                            .padding(.horizontal, compact ? 14 : 18)
                            .padding(.vertical, 7)
                            .background(active ? theme.card : .clear, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(active ? .isSelected : [])
                }
            }
            .padding(3)
            .background(theme.chip, in: Capsule())
        }
    }
}

// MARK: - Empty / skeleton / stale banner

public struct EmptyCard: View {
    @Environment(\.theme) private var theme
    public let title: String
    public var sub: String?
    public var icon: CampusIconName = .sun
    public var actionTitle: String?
    public var onAction: (() -> Void)?
    public init(title: String, sub: String? = nil, icon: CampusIconName = .sun,
                actionTitle: String? = nil, onAction: (() -> Void)? = nil) {
        self.title = title
        self.sub = sub
        self.icon = icon
        self.actionTitle = actionTitle
        self.onAction = onAction
    }
    public var body: some View {
        VStack(spacing: 10) {
            CampusIcon(icon, size: 36, color: theme.grey)
            Text(title).font(.campus(14.5, .medium)).foregroundStyle(theme.ink)
            if let sub { Text(sub).font(.campus(12.5)).foregroundStyle(theme.grey).multilineTextAlignment(.center) }
            if let actionTitle, let onAction {
                Button(action: onAction) {
                    Text(actionTitle).font(.campus(13, .semibold)).foregroundStyle(.white)
                        .padding(.horizontal, 18).padding(.vertical, 10)
                        .background(theme.iris, in: Capsule())
                }
                .buttonStyle(PressScaleButtonStyle())
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 44).padding(.horizontal, 20)
        .background(theme.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .shadowSpec(Shadows.card(theme))
    }
}

public struct SkeletonBlock: View {
    @Environment(\.theme) private var theme
    public var height: CGFloat
    public var radius: CGFloat
    @State private var shimmer = false
    public init(height: CGFloat, radius: CGFloat = Radius.card) {
        self.height = height
        self.radius = radius
    }
    public var body: some View {
        RoundedRectangle(cornerRadius: radius, style: .continuous)
            .fill(theme.chip.opacity(shimmer ? 0.55 : 0.9))
            .frame(height: height)
            .animation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true), value: shimmer)
            .onAppear { shimmer = true }
    }
}

public struct NoticeBanner: View {
    @Environment(\.theme) private var theme
    public let text: String
    public var tone: Color?
    public init(_ text: String, tone: Color? = nil) {
        self.text = text
        self.tone = tone
    }
    public var body: some View {
        Text(text)
            .font(.campus(12))
            .foregroundStyle(theme.slate)
            .multilineTextAlignment(.leading)
            .padding(.horizontal, 14).padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(theme.card, in: RoundedRectangle(cornerRadius: Radius.picture, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Radius.picture, style: .continuous).stroke(theme.hairline, lineWidth: 1))
    }
}

/// Toast overlay used after actions (favorite, subscribe, copy).
public struct ToastView: View {
    @Environment(\.theme) private var theme
    public let message: String
    public init(_ message: String) { self.message = message }
    public var body: some View {
        Text(message)
            .font(.campus(13, .semibold))
            .foregroundStyle(theme.card)
            .padding(.horizontal, 16).padding(.vertical, 10)
            .background(theme.ink.opacity(0.94), in: Capsule())
            .shadowSpec(Shadows.tab(theme))
    }
}

// MARK: - Status pill

public struct StatusPill: View {
    @Environment(\.theme) private var theme
    public let status: ConnectorStatus
    public var withDot: Bool = true
    public init(status: ConnectorStatus, withDot: Bool = true) {
        self.status = status
        self.withDot = withDot
    }
    public var body: some View {
        HStack(spacing: 6) {
            if withDot {
                Circle().fill(ConnectorStatusColor.fill(status.rawValue, theme)).frame(width: 7, height: 7)
            }
            Text(status.label).font(.campus(12, .semibold))
                .foregroundStyle(ConnectorStatusColor.text(status.rawValue, theme))
        }
        .padding(.horizontal, 10).padding(.vertical, 5)
        .background(ConnectorStatusColor.soft(status.rawValue, theme), in: Capsule())
    }
}

/// Progress track reused in charger cards and port detail.
public struct ProgressTrack: View {
    @Environment(\.theme) private var theme
    public let fraction: Double
    public var color: Color?
    public var height: CGFloat = 5
    public init(fraction: Double, color: Color? = nil, height: CGFloat = 5) {
        self.fraction = max(0, min(1, fraction))
        self.color = color
        self.height = height
    }
    public var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(theme.chip)
                Capsule().fill(color ?? theme.iris).frame(width: geo.size.width * fraction)
            }
        }
        .frame(height: height)
    }
}

// MARK: - Screen background

public struct CampusBackground: View {
    @Environment(\.theme) private var theme
    public init() {}
    public var body: some View {
        theme.ground.ignoresSafeArea()
    }
}


// MARK: - Snapshot-friendly scroll container

private struct SnapshotModeKey: EnvironmentKey { static let defaultValue = false }

public extension EnvironmentValues {
    /// When true, `AdaptiveScroll` renders its content directly (no ScrollView).
    /// Needed for `ImageRenderer` on macOS, which does not draw ScrollView contents.
    var snapshotMode: Bool {
        get { self[SnapshotModeKey.self] }
        set { self[SnapshotModeKey.self] = newValue }
    }
}

public struct AdaptiveScroll<Content: View>: View {
    @Environment(\.snapshotMode) private var snapshot
    public let content: Content
    public init(@ViewBuilder content: () -> Content) { self.content = content() }
    public var body: some View {
        if snapshot {
            content
        } else {
            ScrollView { content }.scrollIndicators(.hidden)
        }
    }
}


/// Search field that falls back to static text under `snapshotMode`
/// (macOS ImageRenderer cannot paint native TextField chrome).
public struct CampusSearchField: View {
    @Environment(\.theme) private var theme
    @Environment(\.snapshotMode) private var snapshot
    public let placeholder: String
    @Binding public var text: String
    public var height: CGFloat = 42
    private let capsule: Bool
    public init(placeholder: String, text: Binding<String>, height: CGFloat = 42, capsule: Bool = false) {
        self.placeholder = placeholder
        self._text = text
        self.height = height
        self.capsule = capsule
    }
    public var body: some View {
        HStack(spacing: 8) {
            CampusIcon(.search, size: 15, color: theme.grey)
            if snapshot {
                Text(text.isEmpty ? placeholder : text).font(.campus(13))
                    .foregroundStyle(text.isEmpty ? theme.grey : theme.ink).lineLimit(1)
            } else {
                TextField(placeholder, text: $text)
                    .font(.campus(13)).foregroundStyle(theme.ink)
                    .autocorrectionDisabled()
            }
            if !text.isEmpty && !snapshot {
                Button { text = "" } label: {
                    CampusIcon(.close, size: 14, color: theme.grey).frame(width: 24, height: 24)
                }.buttonStyle(.plain)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, capsule ? 16 : 12)
        .frame(height: height)
        .background(capsule && !theme.isDark ? Color(hex: "#e7ebf0") : theme.chip,
                    in: RoundedRectangle(cornerRadius: capsule ? height / 2 : Radius.picture, style: .continuous))
    }
}


/// Horizontal scroller that falls back to a plain HStack under `snapshotMode`
/// (macOS `ImageRenderer` does not paint ScrollView content).
public struct AdaptiveHScroll<Content: View>: View {
    @Environment(\.snapshotMode) private var snapshot
    public let height: CGFloat
    public let content: Content
    public init(height: CGFloat = 44, @ViewBuilder content: () -> Content) {
        self.height = height
        self.content = content()
    }
    public var body: some View {
        if snapshot {
            GeometryReader { geo in
                content
                    .fixedSize(horizontal: true, vertical: false)
                    .frame(width: geo.size.width, alignment: .leading)
                    .clipped()
            }
            .frame(height: height)
        } else {
            ScrollView(.horizontal, showsIndicators: false) { content }
        }
    }
}


// MARK: - Keychain credential store (iOS Keychain, macOS via same API)

import Security

/// Stores the anonymous device credential (`cc_dev_…`) in Keychain with
/// `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, matching ADR-006's intent
/// (credential never leaves the device). Not used on non-Apple targets.
public final class KeychainCredentialStore: DeviceCredentialStore, @unchecked Sendable {
    private let service: String
    private let account: String
    private let lock = NSLock()

    public init(service: String, account: String) {
        self.service = service
        self.account = account
    }

    public func load() throws -> DeviceCredential? {
        lock.lock(); defer { lock.unlock() }
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else {
            throw ChargeAPIError("读取设备凭证失败（\(status)）", status: 500, code: "KEYCHAIN_READ")
        }
        return try? JSONDecoder().decode(DeviceCredential.self, from: data)
    }

    public func save(_ value: DeviceCredential) throws {
        lock.lock(); defer { lock.unlock() }
        let data = try JSONEncoder().encode(value)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        let update: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        var status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            let attrs: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: account,
                kSecValueData as String: data,
                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            ]
            status = SecItemAdd(attrs as CFDictionary, nil)
        }
        guard status == errSecSuccess else {
            throw ChargeAPIError("保存设备凭证失败（\(status)）", status: 500, code: "KEYCHAIN_WRITE")
        }
    }

    public func clear() throws {
        lock.lock(); defer { lock.unlock() }
        try deleteSilently()
    }

    private func deleteSilently() throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw ChargeAPIError("清除设备凭证失败（\(status)）", status: 500, code: "KEYCHAIN_DELETE")
        }
    }
}

/// In-memory fallback for tests/previews that must never touch Keychain.
public final class PreviewCredentialStore: DeviceCredentialStore, @unchecked Sendable {
    private var value: DeviceCredential?
    public init(_ value: DeviceCredential? = nil) { self.value = value }
    public func load() throws -> DeviceCredential? { value }
    public func save(_ v: DeviceCredential) throws { value = v }
    public func clear() throws { value = nil }
}
