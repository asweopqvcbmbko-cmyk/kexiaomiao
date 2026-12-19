import SwiftUI
import CampusDesign
import CampusCore

struct CampusAboutView: View {
    @Environment(\.theme) private var theme
    let academic: AcademicController?
    let hasUpdate: Bool
    let openUpdates: () -> Void
    let replayOnboarding: () -> Void
    let openPrivacy: () -> Void

    private let repository = CampusReleaseManifest.repositoryURL

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            versionCard

            SurfaceCard(radius: Radius.card, padding: 0) {
                VStack(spacing: 0) {
                    Link(destination: repository) {
                        CampusAboutRow(title: "项目仓库", detail: String(repository.path.dropFirst()), accessory: .external)
                    }
                    divider()
                    if let academic {
                        CampusAboutTermRow(academic: academic)
                    } else {
                        CampusAboutTermRow.label(week: CampusTeachingClock.stableCalendarWeek(at: .now))
                    }
                }
            }
            .buttonStyle(PressScaleButtonStyle())

            SurfaceCard(radius: Radius.card, padding: 0) {
                VStack(spacing: 0) {
                    Button(action: replayOnboarding) {
                        CampusAboutRow(title: "重新查看新手引导", icon: .book, tint: theme.hueBlue, accessory: .arrow)
                    }
                    divider()
                    Button(action: openPrivacy) {
                        CampusAboutRow(title: "隐私许可", accessory: .arrow)
                    }
                    divider()
                    Link(destination: repository.appending(path: "blob/v\(CampusReleaseManifest.portBaseline)/LICENSE")) {
                        CampusAboutRow(title: "开源许可", value: "MIT License")
                    }
                }
            }
            .buttonStyle(PressScaleButtonStyle())

            VStack(alignment: .leading, spacing: 9) {
                Text("项目致谢")
                    .font(.campus(13.5, .semibold)).foregroundStyle(theme.grey)
                    .padding(.leading, 16)
                    .accessibilityAddTraits(.isHeader)
                SurfaceCard(radius: Radius.card, padding: 0) {
                    VStack(spacing: 0) {
                        CampusAboutRow(title: "iOS 原生", detail: "使用 SwiftUI 构建",
                                       icon: .grid, tint: theme.hueBlue)
                        divider(leading: 52)
                        CampusAboutRow(title: "SleepDown-Schedule", detail: "界面动效与视觉参考",
                                       icon: .github, tint: theme.slate)
                    }
                }
            }
        }
    }

    private var versionCard: some View {
        VStack(spacing: 22) {
            VStack(spacing: 8) {
                Text("科小喵")
                    .font(.campus(35, .bold))
                    .accessibilityAddTraits(.isHeader)
                Text(CampusReleaseController.installedNumber)
                    .font(.campus(20, .semibold)).monospacedDigit()
            }
            Button {
                Haptics.light()
                openUpdates()
            } label: {
                HStack(spacing: 7) {
                    Text(hasUpdate ? "发现新版本" : "检查更新").font(.campus(15, .bold))
                    CampusIcon(.external, size: 15, color: .white)
                        .accessibilityHidden(true)
                }
                .padding(.horizontal, 21)
                .frame(minHeight: 44)
                .background(.white.opacity(0.16), in: Capsule())
                .overlay { Capsule().strokeBorder(.white.opacity(0.34), lineWidth: 1) }
            }
            .buttonStyle(PressScaleButtonStyle())
        }
        .foregroundStyle(.white)
        .multilineTextAlignment(.center)
        .padding(.horizontal, 18)
        .padding(.vertical, 34)
        .frame(maxWidth: .infinity, minHeight: 280)
        .background {
            ZStack {
                LinearGradient(colors: [Color(hex: "#182150"), Color(hex: "#333487"), Color(hex: "#222052")],
                               startPoint: .topLeading, endPoint: .bottomTrailing)
                Circle()
                    .fill(.radialGradient(colors: [Color(hex: "#b4bbef").opacity(0.68), Color(hex: "#6a64c3").opacity(0.20)],
                                          center: .topLeading, startRadius: 16, endRadius: 250))
                    .frame(width: 285, height: 285)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .offset(x: 61, y: -72)
                Circle()
                    .fill(.radialGradient(colors: [Color(hex: "#99c4ed").opacity(0.68), Color(hex: "#707ed3").opacity(0.24)],
                                          center: .top, startRadius: 12, endRadius: 235))
                    .frame(width: 254, height: 254)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                    .offset(x: -54, y: 106)
            }
            .accessibilityHidden(true)
        }
        .clipShape(RoundedRectangle(cornerRadius: 27))
        .shadow(color: Color(hex: "#1c2154").opacity(0.23), radius: 15, x: 0, y: 10)
    }

    private func divider(leading: CGFloat = 16) -> some View {
        Divider().overlay(theme.outline.opacity(0.40)).padding(.leading, leading)
    }
}

private struct CampusAboutTermRow: View {
    @ObservedObject var academic: AcademicController

    var body: some View {
        Self.label(week: academic.teachingWeek(), term: academic.term)
    }

    static func label(week: Int?, term: String = "") -> some View {
        let details = [week.map { "第 \($0) 教学周" } ?? "教学周暂未同步", term]
            .filter { !$0.isEmpty }.joined(separator: " · ")
        return CampusAboutRow(title: "当前学期与教学周", detail: details)
    }
}

private struct CampusAboutRow: View {
    @Environment(\.theme) private var theme
    let title: String
    var detail: String?
    var value: String?
    var icon: CampusIconName?
    var tint: Color?
    var accessory: CampusIconName?

    var body: some View {
        HStack(spacing: 12) {
            if let icon {
                CampusIcon(icon, size: 21, color: tint ?? theme.iris)
                    .frame(width: 24)
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                if let detail {
                    Text(detail).font(.campus(13.5)).foregroundStyle(theme.grey)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let value { Text(value).font(.campus(13.5)).foregroundStyle(theme.grey) }
            if let accessory {
                CampusIcon(accessory, size: 14, color: theme.faint).accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(minHeight: 51)
        .contentShape(Rectangle())
    }
}
