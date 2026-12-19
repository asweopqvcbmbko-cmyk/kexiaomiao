#if os(iOS)
import SwiftUI
import CampusDesign
import CampusCore

struct CampusWidgetSettings: View {
    @Environment(\.theme) private var theme
    @State private var glass = CampusWidgetData.read(.glass, as: Bool.self) ?? true
    @State private var opacity = CampusWidgetData.read(.opacity, as: Double.self) ?? 0.86
    @State private var weekends = CampusWidgetData.read(.weekend, as: Bool.self) ?? false
    @Binding var showingHelp: Bool
    @State private var helpMode: CampusWidgetMode?

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Text("外观样式").font(.campus(13, .semibold)).foregroundStyle(theme.grey)
            SurfaceCard(padding: 16) {
                VStack(alignment: .leading, spacing: 14) {
                    CampusSettingLabel(title: "卡片材质", detail: "磨砂玻璃带渐变微光边缘。")
                    CampusSegmented(options: [(true, "磨砂玻璃"), (false, "纯净卡片")],
                                    selection: $glass, liquid: true)
                    Divider()
                    HStack {
                        CampusSettingLabel(title: "背景不透明度")
                        Spacer()
                        Text(opacity, format: .percent.precision(.fractionLength(0)))
                            .font(.campus(14, .semibold)).monospacedDigit()
                    }
                    Slider(value: $opacity, in: 0.35...1, step: 0.01, onEditingChanged: { editing in
                        if !editing { CampusWidgetData.write(opacity, as: .opacity) }
                    })
                    .accessibilityLabel("背景不透明度")
                    Divider()
                    Toggle(isOn: $weekends) {
                        CampusSettingLabel(title: "整周课表常显周末", detail: "周末有课时会自动显示。")
                    }
                }
                .foregroundStyle(theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            Text("桌面小组件（3 款）").font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                .padding(.horizontal, 5)
            ForEach(CampusWidgetMode.allCases) { mode in preview(mode) }
        }
        .tint(theme.iris)
        .onChange(of: glass) { _, value in CampusWidgetData.write(value, as: .glass) }
        .onChange(of: weekends) { _, value in CampusWidgetData.write(value, as: .weekend) }
        .onChange(of: showingHelp) { _, showing in
            if !showing { helpMode = nil }
        }
        .alert(helpMode?.title ?? "添加小组件", isPresented: $showingHelp) {
            Button("知道了", role: .cancel) {}
        } message: {
            Text(addingInstructions)
        }
    }

    private var addingInstructions: String {
        let choice = helpMode?.title ?? "想添加的小组件"
        let instructions = "长按 iPhone 主屏幕空白处，点「编辑 → 添加小组件」，搜索「科小喵」，选择\(choice)。"
        #if targetEnvironment(simulator)
        return instructions + "\n\n如果模拟器的浏览页空白，先点一下「搜索小组件」查看应用列表。"
        #else
        return instructions
        #endif
    }

    private func preview(_ mode: CampusWidgetMode) -> some View {
        let real = CampusWidgetSnapshot.read()
        let sample = switch mode {
        case .today, .week: real.schedule == nil
        case .status: real.exam == nil && real.tasks == nil && real.electricity == nil
        }
        var data = sample ? CampusWidgetSnapshot.sample() : real
        data.glass = glass
        data.opacity = opacity
        data.weekends = weekends
        let tint: Color = switch mode {
        case .today: theme.hueBlue
        case .week: theme.iris
        case .status: theme.hueTeal
        }
        let title: String = switch mode {
        case .today: "今日课表（中号）"
        case .week: "整周课表（大号）"
        case .status: "校园状态（小号）"
        }
        let caption: String = switch mode {
        case .today: "查看当天课程、时间和教室"
        case .week: "查看整周课程，突出显示今天"
        case .status: "查看近期考试、学习通待办和宿舍电量"
        }
        return VStack(alignment: .leading, spacing: 13) {
            CampusWidgetContent(mode: mode, data: data)
                .padding(14)
                .frame(maxWidth: mode == .status ? 232 : .infinity)
                .frame(height: mode == .week ? 154 : 108)
                .background {
                    CampusWidgetBackground(data: data).clipShape(RoundedRectangle(cornerRadius: 19))
                }
                .overlay(RoundedRectangle(cornerRadius: 19).strokeBorder(.white.opacity(0.55), lineWidth: 1))
            HStack {
                CampusSettingLabel(title: title, detail: sample ? caption + " · 示例预览" : caption)
                Spacer(minLength: 4)
                CampusGlassAction("查看添加步骤", prominent: true) {
                    helpMode = mode
                    showingHelp = true
                }
            }
        }
        .padding(15)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.linearGradient(colors: [tint.opacity(0.20), theme.hueBlue.opacity(0.13)],
                                    startPoint: .topLeading, endPoint: .bottomTrailing),
                    in: RoundedRectangle(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(tint.opacity(0.15), lineWidth: 1))
    }
}
#endif
