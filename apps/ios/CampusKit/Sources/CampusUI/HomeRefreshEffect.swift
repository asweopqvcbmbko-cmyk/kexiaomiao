import SwiftUI

extension View {
    func homeRefreshEffect(loading: Bool, succeeded: Bool, radius: CGFloat, tint: Color) -> some View {
        modifier(HomeRefreshEffect(loading: loading, succeeded: succeeded, radius: radius, tint: tint))
    }
}

private struct HomeRefreshEffect: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var wave: Date?
    let loading: Bool
    let succeeded: Bool
    let radius: CGFloat
    let tint: Color

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: radius, style: .continuous) }

    func body(content: Content) -> some View {
        content
            .overlay {
                Group {
                    if reduceMotion {
                        if loading { shape.strokeBorder(tint.opacity(0.25), lineWidth: 1) }
                    } else {
                        if loading { shimmer }
                        if let wave { ripple(from: wave) }
                    }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
            .onChange(of: loading) { old, new in
                if old, !new, succeeded, !reduceMotion { wave = Date() }
                if new { wave = nil }
            }
            .task(id: wave) {
                guard let started = wave else { return }
                do { try await Task.sleep(for: .milliseconds(900)) } catch { return }
                if wave == started { wave = nil }
            }
    }

    private var shimmer: some View {
        TimelineView(.animation(minimumInterval: 1 / 30)) { context in
            GeometryReader { proxy in
                let elapsed = context.date.timeIntervalSinceReferenceDate
                let time = elapsed.truncatingRemainder(dividingBy: 1.15) / 1.15
                let progress = (1 - cos(time * .pi)) / 2
                LinearGradient(colors: [.clear, tint.opacity(0.85), .clear], startPoint: .leading, endPoint: .trailing)
                    .frame(width: proxy.size.width * 0.6, height: 2.5)
                    .offset(x: proxy.size.width * (-0.6 + 1.6 * progress))
            }
        }
        .clipShape(shape)
    }

    private func ripple(from started: Date) -> some View {
        TimelineView(.animation(minimumInterval: 1 / 30)) { context in
            let time = max(0, min(1, context.date.timeIntervalSince(started) / 0.88))
            let progress = 1 - pow(1 - time, 3)
            shape
                .strokeBorder(tint.opacity(0.55 * (1 - progress)), lineWidth: 2)
                .overlay(alignment: .topTrailing) {
                    RadialGradient(colors: [tint.opacity(0.34), tint.opacity(0.10), .clear],
                                   center: .center, startRadius: 0, endRadius: 32)
                        .frame(width: 64, height: 64)
                        .scaleEffect(0.2 + 10.8 * progress)
                        .opacity(1 - time)
                        .offset(x: 24, y: -24)
                }
                .clipShape(shape)
        }
    }
}
