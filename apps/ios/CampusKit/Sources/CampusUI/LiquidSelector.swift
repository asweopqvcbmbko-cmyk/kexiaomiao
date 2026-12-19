import SwiftUI
import CampusDesign

/// A single glass lens travels across the track. Dragging previews a destination,
/// then commits the selection on release so the page does not change under the finger.
struct LiquidSelector<Value: Hashable, Label: View>: View {
    enum Style { case segmented, dock }

    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @AppStorage("campus.appearance.refraction") private var refraction = true
    @GestureState private var touching = false
    @State private var trackSize = CGSize.zero
    @State private var contact: Contact?
    @State private var pressTask: Task<Void, Never>?
    @State private var lensX: CGFloat?
    @State private var lensY: CGFloat = 0
    @State private var stretch: CGFloat = 0
    @State private var rimStrength: CGFloat = 0
    @State private var suppressTap = false

    let options: [Value]
    let selection: Value
    let style: Style
    let height: CGFloat
    let supportsRefraction: Bool
    let onSelect: (Value) -> Void
    @ViewBuilder let label: (Value, Bool) -> Label

    private struct Contact {
        let id = UUID()
        var latest: CGPoint
        var leftTrack = false
        var dragging = false
    }

    private var usesLens: Bool { supportsRefraction && refraction && !reduceTransparency && !reduceMotion }
    private var inset: CGFloat { style == .dock ? 6 : 4 }
    private var spacing: CGFloat { style == .dock ? 0 : 2 }
    private var itemWidth: CGFloat { itemWidth(for: trackSize) }
    private var selectedIndex: Int? { options.firstIndex(of: selection) }
    private var restX: CGFloat { center(at: selectedIndex ?? 0) }
    private var lensHeight: CGFloat { height * (1 + 0.27 * rimStrength) }
    private var settling: Animation? { reduceMotion ? nil : .spring(response: 0.34, dampingFraction: 0.78) }

    var body: some View {
        GeometryReader { geometry in
            selector(in: geometry.size)
        }
        .frame(height: height + 2 * inset)
        .onGeometryChange(for: CGSize.self) { $0.size } action: { trackSize = $0 }
    }

    private func selector(in size: CGSize) -> some View {
        let width = itemWidth(for: size)
        let selectedX = inset + width / 2 + CGFloat(selectedIndex ?? 0) * (width + spacing)

        return ZStack(alignment: .topLeading) {
            track
            if selectedIndex != nil, width > 0 {
                restingPill
                    .frame(width: width, height: height)
                    .position(x: selectedX, y: inset + height / 2)
                    .opacity(lensX == nil ? 1 : 0)
                    .accessibilityHidden(true)
            }
            HStack(spacing: spacing) {
                ForEach(options, id: \.self) { value in
                    let active = value == selection
                    Button {
                        guard !suppressTap, lensX == nil else { return }
                        choose(value, animateLens: usesLens && style == .segmented)
                    } label: {
                        label(value, active && lensX == nil)
                            .frame(maxWidth: .infinity)
                            .frame(height: height)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(active ? [.isSelected] : [])
                }
            }
            .padding(inset)
        }
        .compositingGroup()
        .modifier(LiquidRefraction(center: CGPoint(x: lensX ?? selectedX, y: inset + height / 2 + lensY),
                                   halfSize: CGSize(width: (width + stretch) / 2, height: lensHeight / 2),
                                   strength: rimStrength, dark: theme.isDark))
        .overlay(alignment: .topLeading) {
            if let lensX, width > 0 {
                floatingRim.frame(width: width + stretch, height: lensHeight)
                    .position(x: lensX, y: inset + height / 2 + lensY)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .contentShape(Capsule())
        .simultaneousGesture(finger, including: usesLens ? .all : .none)
        .onChange(of: touching) { _, active in
            // Scrolls and OS gestures can cancel a touch before onEnded fires.
            if !active, let id = contact?.id {
                Task { @MainActor in
                    await Task.yield()
                    if contact?.id == id { finish(at: nil) }
                }
            }
        }
        .onChange(of: usesLens) { _, enabled in if !enabled { finish(at: nil) } }
        .onDisappear { pressTask?.cancel() }
        .animation(settling, value: selection)
    }

    private func itemWidth(for size: CGSize) -> CGFloat {
        max(0, (size.width - 2 * inset - spacing * CGFloat(max(0, options.count - 1))) / CGFloat(max(1, options.count)))
    }

    @ViewBuilder private var track: some View {
        if style == .segmented {
            Capsule().fill(theme.isDark ? .white.opacity(0.08) : .black.opacity(0.055))
        } else {
            Capsule()
                .fill(theme.card)
                .overlay {
                    if refraction && !reduceTransparency {
                        Capsule().fill(.linearGradient(colors: [.white.opacity(theme.isDark ? 0.065 : 0.46),
                                                                 theme.iris.opacity(theme.isDark ? 0.055 : 0.018)],
                                                       startPoint: .top, endPoint: .bottom))
                    }
                }
                .overlay(Capsule().strokeBorder(.white.opacity(theme.isDark ? 0.17 : 0.88), lineWidth: 1))
                .shadow(color: .black.opacity(theme.isDark ? 0.38 : 0.14), radius: 15, x: 0, y: 10)
        }
    }

    @ViewBuilder private var restingPill: some View {
        if style == .dock {
            Capsule().fill(LinearGradient(colors: [theme.card, theme.irisTint.opacity(0.5)], startPoint: .top, endPoint: .bottom))
                .overlay(Capsule().strokeBorder(theme.iris.opacity(theme.isDark ? 0.33 : 0.13), lineWidth: 1))
                .shadow(color: theme.iris.opacity(0.14), radius: 5, x: 0, y: 3)
        } else {
            Capsule().fill(theme.isDark ? Color.white.opacity(0.13) : theme.card)
        }
    }

    private var floatingRim: some View {
        Capsule()
            .strokeBorder(LinearGradient(stops: [.init(color: .white.opacity(0.93), location: 0.08),
                                                 .init(color: theme.iris.opacity(0.42), location: 0.22),
                                                 .init(color: .white.opacity(0.61), location: 0.44),
                                                 .init(color: theme.hueTeal.opacity(0.52), location: 0.77),
                                                 .init(color: .white.opacity(0.94), location: 0.94)],
                                         startPoint: .bottomLeading, endPoint: .topTrailing), lineWidth: 1)
            .shadow(color: .black.opacity(theme.isDark ? 0.43 : 0.28), radius: 7, x: 0, y: 6)
            .shadow(color: theme.iris.opacity(0.19), radius: 3, x: 0, y: 2)
            .opacity(rimStrength)
    }

    private var finger: some Gesture {
        DragGesture(minimumDistance: 0)
            .updating($touching) { _, active, _ in active = true }
            .onChanged { value in
                guard selectedIndex != nil, itemWidth > 1 else { return }
                if contact == nil {
                    let press = Contact(latest: value.location)
                    contact = press
                    if style == .segmented && option(at: value.startLocation.x) == selection {
                        moveLens(to: value.location)
                    } else {
                        pressTask = Task { @MainActor in
                            do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
                            if contact?.id == press.id, contact?.leftTrack == false, let latest = contact?.latest {
                                moveLens(to: latest)
                            }
                        }
                    }
                }
                contact?.latest = value.location
                let horizontal = abs(value.translation.width)
                let vertical = abs(value.translation.height)
                if contact?.dragging == false, vertical > 9, vertical > horizontal * 1.15 {
                    contact?.leftTrack = true
                    pressTask?.cancel()
                    if rimStrength > 0 { settle(to: nil) }
                }
                if horizontal > 6 && horizontal > vertical * 1.18 {
                    contact?.dragging = true
                }
                if contact?.leftTrack == false, rimStrength > 0 || contact?.dragging == true {
                    moveLens(to: value.location)
                }
            }
            .onEnded { value in finish(at: value.location) }
    }

    private func center(at index: Int) -> CGFloat { inset + itemWidth / 2 + CGFloat(index) * (itemWidth + spacing) }

    private func option(at x: CGFloat) -> Value? {
        guard !options.isEmpty, itemWidth > 1 else { return nil }
        let index = min(options.count - 1, max(0, Int(round((x - center(at: 0)) / (itemWidth + spacing)))))
        return options[index]
    }

    private func moveLens(to point: CGPoint) {
        guard !options.isEmpty else { return }
        let first = center(at: 0), last = center(at: options.count - 1)
        let clamped = min(last, max(first, point.x))
        let overrun = point.x - clamped
        let x = clamped + overrun / (4 + abs(overrun) / 12)
        let y = min(7, max(-7, (point.y - trackSize.height / 2) * 0.16))
        let enlarging = rimStrength == 0
        if enlarging { suppressTap = true }
        withAnimation(enlarging ? settling : nil) {
            lensX = x
            lensY = y
            stretch = itemWidth * 0.12 + min(7, abs(overrun) * 0.13)
            rimStrength = 1
        }
    }

    private func finish(at point: CGPoint?) {
        pressTask?.cancel()
        let leftTrack = contact?.leftTrack == true
        contact = nil
        guard lensX != nil else { return }
        let inside = !leftTrack && (point.map { (-20...(trackSize.height + 20)).contains($0.y) } ?? false)
        let next = inside ? point.flatMap { option(at: $0.x) } : nil
        if let next { choose(next, animateLens: false) }
        settle(to: next)
        Task { @MainActor in
            await Task.yield()
            if contact == nil { suppressTap = false }
        }
    }

    private func choose(_ option: Value, animateLens: Bool) {
        guard option != selection else { return }
        Haptics.light()
        if animateLens, itemWidth > 1, selectedIndex != nil { travel(to: option) }
        withAnimation(settling) { onSelect(option) }
    }

    private func travel(to option: Value) {
        guard let destination = options.firstIndex(of: option) else { return }
        lensX = restX
        withAnimation(settling, completionCriteria: .logicallyComplete) {
            lensX = center(at: destination)
            stretch = itemWidth * 0.12
            rimStrength = 1
        } completion: {
            if contact == nil, rimStrength == 1 { settle(to: option) }
        }
    }

    private func settle(to next: Value?) {
        let destination = next.flatMap { options.firstIndex(of: $0) }.map(center(at:)) ?? restX
        withAnimation(settling, completionCriteria: .logicallyComplete) {
            lensX = destination
            lensY = 0
            stretch = 0
            rimStrength = 0
        } completion: {
            if rimStrength == 0 { lensX = nil }
        }
    }
}

private struct LiquidRefraction: AnimatableModifier {
    var center: CGPoint
    var halfSize: CGSize
    var strength: CGFloat
    let dark: Bool

    var animatableData: AnimatablePair<AnimatablePair<CGFloat, CGFloat>, AnimatablePair<AnimatablePair<CGFloat, CGFloat>, CGFloat>> {
        get { .init(.init(center.x, center.y), .init(.init(halfSize.width, halfSize.height), strength)) }
        set {
            center = CGPoint(x: newValue.first.first, y: newValue.first.second)
            halfSize = CGSize(width: newValue.second.first.first, height: newValue.second.first.second)
            strength = newValue.second.second
        }
    }

    @ViewBuilder func body(content: Content) -> some View {
        #if os(iOS)
        content.layerEffect(ShaderLibrary.bundle(.module).campusLiquidLens(.float2(center), .float2(halfSize),
                            .float(strength), .float(dark ? 1 : 0)),
                            maxSampleOffset: CGSize(width: 30, height: 18), isEnabled: strength > 0.001)
        #else
        content
        #endif
    }
}
