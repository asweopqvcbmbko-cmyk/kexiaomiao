import SwiftUI
import CampusDesign

struct HomePowerCard: View {
    @Environment(\.theme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("campus.home.powerTab") private var tab = "aircon"
    @ObservedObject var controller: DormElectricityController
    @ObservedObject var aircon: AirconElectricityController
    @State private var bindingOpen = false
    @State private var airconOpen = false

    private var lighting: Bool { tab == "lighting" }
    private var airconLow: Bool { aircon.reading.map { $0.remaining <= 30 } ?? false }
    private var low: Bool { lighting ? controller.reading?.low == true : airconLow }
    private var remaining: Double? { lighting ? controller.reading?.remaining : aircon.reading?.remaining }
    private var roomName: String? {
        lighting ? controller.reading?.name ?? controller.room?.name : aircon.reading?.roomName ?? aircon.room?.name
    }
    private var loading: Bool { lighting ? controller.loading : aircon.loading }
    private var error: CampusPortalError? { lighting ? controller.error : aircon.error }
    private var cachedReading: Bool { lighting ? controller.cachedReading : aircon.cachedReading }
    private var readingDate: Date? { lighting ? controller.readingUpdatedAt : aircon.readingUpdatedAt }

    var body: some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    HStack(spacing: 2) {
                        segment("aircon", "空调电", .air)
                        segment("lighting", "照明电", .bolt)
                    }
                    .padding(3)
                    .background(theme.chip, in: Capsule())

                    Spacer(minLength: 0)
                    Button(action: open) {
                        Text(roomName ?? "未绑定宿舍")
                            .font(.campus(11, .medium)).foregroundStyle(theme.slate)
                            .lineLimit(1)
                    }
                    .buttonStyle(.plain)
                }

                Button(action: open) {
                    VStack(alignment: .leading, spacing: 7) {
                        content
                    }
                    .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressScaleButtonStyle(scale: 0.99))

                HStack(spacing: 4) {
                    ForEach(["aircon", "lighting"], id: \.self) { value in
                        Capsule()
                            .fill(tab == value ? theme.grey : theme.outline)
                            .frame(width: tab == value ? 12 : 5, height: 5)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
                .accessibilityHidden(true)
            }
            .simultaneousGesture(DragGesture(minimumDistance: 44).onEnded { value in
                let delta = value.translation
                guard abs(delta.width) >= 44, abs(delta.width) > abs(delta.height) * 1.3 else { return }
                select(lighting ? "aircon" : "lighting")
            })
        }
        .overlay {
            if low {
                RoundedRectangle(cornerRadius: Radius.card).strokeBorder(theme.statusCharging.opacity(0.45))
                    .allowsHitTesting(false)
            }
        }
        .homeRefreshEffect(loading: loading && roomName != nil,
                           succeeded: error == nil && remaining != nil,
                           radius: Radius.card, tint: theme.iris)
        .sheet(isPresented: $bindingOpen, onDismiss: { Task { await controller.restoreIfNeeded() } }) {
            DormElectricityView(controller: controller)
        }
        .sheet(isPresented: $airconOpen, onDismiss: { Task { await aircon.restoreIfNeeded() } }) {
            AirconElectricityView(controller: aircon)
        }
        .task { await controller.restoreIfNeeded() }
        .task { await aircon.restoreIfNeeded() }
    }

    private func select(_ target: String) {
        guard tab != target else { return }
        Haptics.light()
        withAnimation(reduceMotion ? nil : Motion.spring) { tab = target }
    }

    private func open() {
        Haptics.light()
        if lighting { bindingOpen = true }
        else { airconOpen = true }
    }

    private func segment(_ value: String, _ title: String, _ icon: CampusIconName) -> some View {
        let active = tab == value
        let showLow = !active && (value == "lighting" ? controller.reading?.low == true : airconLow)
        return Button { select(value) } label: {
            HStack(spacing: 4) {
                CampusIcon(icon, size: 14, color: active ? theme.hueTeal : theme.grey)
                Text(title).font(.campus(12, active ? .semibold : .medium))
                if showLow {
                    Circle().fill(theme.statusCharging).frame(width: 5, height: 5)
                        .accessibilityLabel(title + "量偏低")
                }
            }
            .foregroundStyle(active ? theme.ink : theme.slate)
            .padding(.horizontal, 9)
            .padding(.vertical, 6)
            .background(active ? theme.card : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    @ViewBuilder private var content: some View {
        if let remaining {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(remaining, format: .number.precision(.fractionLength(0...2)))
                    .font(.campus(57, .bold)).monospacedDigit()
                    .contentTransition(.numericText())
                    .minimumScaleFactor(0.6).lineLimit(1)
                    .foregroundStyle(low ? theme.statusCharging : theme.ink)
                Text(lighting ? "度" : aircon.reading?.unit ?? "度")
                    .font(.campus(13, .medium)).foregroundStyle(theme.slate)
                if low { ChipLabel("电量偏低", selected: true, tint: theme.statusCharging) }
            }
            CampusChipFlow(spacing: 8) {
                Text(lighting ? "照明/插座电表" : "空调专用电表")
                if lighting, let used = controller.reading?.used {
                    Text("已用 \(used, format: .number.precision(.fractionLength(0...2))) 度")
                }
                if loading { Text("正在刷新") }
                else if let readingDate {
                    let updated = readingDate.formatted(.dateTime.month(.twoDigits).day(.twoDigits).hour().minute())
                    Text("\(cachedReading ? "缓存于" : "更新于") \(updated)")
                }
            }
            .font(.campus(12)).foregroundStyle(theme.grey)
        } else if roomName != nil {
            Text(loading ? "正在读取\(lighting ? "照明" : "空调")电量…" :
                    (error == .signIn ? "请重新授权\(lighting ? "统一支付平台" : "空调电查询")" : "暂无读数"))
                .font(.campus(16, .semibold)).foregroundStyle(theme.ink)
            Text(error == .signIn ? "点击检查授权和宿舍绑定。" :
                    error?.errorDescription ?? "可以点此检查宿舍绑定。")
                .font(.campus(12)).foregroundStyle(theme.grey)
        } else {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(lighting ? "绑定宿舍照明/插座电表（乾园/西苑/嘉园/菁园）" : "绑定空调专用电表（与照明电分开计费）")
                    .font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                CampusIcon(.arrow, size: 14, color: theme.iris)
            }
        }
    }
}

private struct DormElectricityView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var controller: DormElectricityController
    @State private var area: DormElectricityOption?
    @State private var building: DormElectricityOption?
    @State private var room: DormElectricityOption?
    @State private var areas: [DormElectricityOption] = []
    @State private var buildings: [DormElectricityOption] = []
    @State private var rooms: [DormElectricityOption] = []
    @State private var problem: CampusPortalError?
    @State private var loading = true
    @State private var portal: CampusPortalDestination?
    @State private var paymentReturn: CampusPortalReader?
    @State private var paymentReader: CampusPortalReader?
    @State private var retry = 0

    private struct Selection: Hashable {
        let area: String?
        let building: String?
        let retry: Int
    }

    private var selection: Selection { Selection(area: area?.id, building: building?.id, retry: retry) }
    private var target: DormElectricityRoom? {
        guard let area, let building, let room else { return nil }
        return DormElectricityRoom(area: area, building: building, room: room)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                CampusBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        if let bound = controller.room {
                            SurfaceCard(padding: 15) {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("当前绑定").font(.campus(12, .medium)).foregroundStyle(theme.grey)
                                    Text(bound.name).font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                                    if let error = controller.error, !controller.loading {
                                        Text(error.errorDescription ?? "").font(.campus(12)).foregroundStyle(theme.slate)
                                    }
                                    HStack {
                                        Button("刷新读数") { Task { await controller.refresh() } }
                                            .disabled(controller.loading)
                                        Spacer()
                                        Button("解除绑定", role: .destructive) {
                                            controller.setRoom(nil)
                                            dismiss()
                                        }
                                    }
                                    .font(.campus(13, .semibold))
                                }
                            }
                        }

                        SurfaceCard(padding: 15) {
                            VStack(alignment: .leading, spacing: 13) {
                                Text("宿舍照明/插座电表").font(.campus(17, .semibold)).foregroundStyle(theme.ink)
                                choice("住宿区", selected: area, options: areas) { option in
                                    guard area != option else { return }
                                    area = option
                                    building = nil
                                    room = nil
                                    buildings = []
                                    rooms = []
                                }
                                choice("楼栋", selected: building, options: buildings) { option in
                                    guard building != option else { return }
                                    building = option
                                    room = nil
                                    rooms = []
                                }
                                choice("房间", selected: room, options: rooms) { room = $0 }
                                if loading {
                                    HStack(spacing: 8) {
                                        ProgressView().controlSize(.small)
                                        Text("正在读取宿舍选项…")
                                    }
                                    .font(.campus(12)).foregroundStyle(theme.grey)
                                }
                                if let problem, !loading {
                                    Text(problem == .signIn ? "宿舍电费使用统一支付平台的会话。请选择授权，学校页面验证完成后返回即可选宿舍。" :
                                            problem.errorDescription ?? "")
                                        .font(.campus(12)).foregroundStyle(theme.slate)
                                    Button(problem == .signIn ? "授权统一支付平台" : "重试") {
                                        if problem == .signIn { portal = DormElectricityService.signIn }
                                        else { retry += 1 }
                                    }
                                    .buttonStyle(.bordered)
                                    if problem != .signIn {
                                        Button("授权统一支付平台") { portal = DormElectricityService.signIn }
                                            .font(.campus(13, .medium))
                                    }
                                } else if !loading, room == nil,
                                          building != nil ? rooms.isEmpty : area != nil ? buildings.isEmpty : areas.isEmpty {
                                    Text("该级暂无可选宿舍，请检查住宿区和楼栋。")
                                        .font(.campus(12)).foregroundStyle(theme.slate)
                                }

                                Button("保存宿舍") {
                                    guard let target else { return }
                                    controller.setRoom(target)
                                    dismiss()
                                }
                                .buttonStyle(.borderedProminent)
                                .disabled(target == nil)
                            }
                        }

                        Button("在统一支付平台查看") {
                            portal = CampusPortalDestination(portal: .education, url: AcademicController.electricityWebsite,
                                                             title: "宿舍电费", returnService: .dormElectricity)
                        }
                        .font(.campus(13, .semibold))
                    }
                    .padding(16)
                }
            }
            .navigationTitle("绑定宿舍照明电费")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
            }
            .tint(theme.iris)
            .task(id: selection) { await load(selection) }
            .sheet(item: $portal, onDismiss: {
                guard let reader = paymentReturn else { return }
                paymentReturn = nil
                paymentReader = reader
                retry += 1
                Task { await controller.refresh() }
            }) { destination in
                CampusPortalSheet(destination: destination, onServiceReturn: { paymentReturn = $0 })
            }
        }
    }

    private func choice(_ label: String, selected: DormElectricityOption?, options: [DormElectricityOption],
                        action: @escaping (DormElectricityOption) -> Void) -> some View {
        HStack {
            Text(label).font(.campus(14, .medium)).foregroundStyle(theme.ink)
            Spacer()
            Menu {
                ForEach(options) { option in
                    Button(option.name) { action(option) }
                }
            } label: {
                HStack(spacing: 7) {
                    Text(selected?.name ?? "请选择").lineLimit(1)
                    Image(systemName: "chevron.up.chevron.down").font(.system(size: 10))
                }
                .font(.campus(13, .medium))
            }
            .disabled(options.isEmpty)
            .accessibilityLabel(label)
            .accessibilityValue(selected?.name ?? "请选择")
        }
        .padding(.vertical, 4)
    }

    private func load(_ requested: Selection) async {
        guard requested == selection, !Task.isCancelled else { return }
        loading = true
        problem = nil
        do {
            let reader = paymentReader ?? CampusPortalReader(portal: .education)
            paymentReader = reader
            let options = try await DormElectricityService.options(area: requested.area, building: requested.building, using: reader)
            guard requested == selection, !Task.isCancelled else { return }
            if requested.building != nil { rooms = options }
            else if requested.area != nil { buildings = options }
            else { areas = options }
        } catch {
            guard requested == selection, !Task.isCancelled else { return }
            problem = (error as? CampusPortalError) ?? .unexpected
        }
        loading = false
    }
}

