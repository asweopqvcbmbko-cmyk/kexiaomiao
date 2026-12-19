import SwiftUI
import CampusDesign
import CampusCore

struct AirconElectricityView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var controller: AirconElectricityController
    @State private var account = ""
    @State private var password = ""
    @State private var buildings: [AirconElectricity.Option] = []
    @State private var levels: [AirconElectricity.Option] = []
    @State private var rooms: [AirconElectricity.Option] = []
    @State private var building: AirconElectricity.Option?
    @State private var level: AirconElectricity.Option?
    @State private var room: AirconElectricity.Option?
    @State private var preferredRoom: AirconElectricity.Room?
    @State private var optionsError: CampusPortalError?
    @State private var loadingOptions = true
    @State private var retry = 0

    private struct Load: Equatable {
        let query: AirconElectricity.Query
        let retry: Int
        let authorized: Bool
        let authorizing: Bool
    }

    private var load: Load {
        let query: AirconElectricity.Query
        if let building, let level { query = .rooms(building: building.id, level: level.id) }
        else if let building { query = .levels(building: building.id) }
        else { query = .buildings }
        return .init(query: query, retry: retry, authorized: controller.authorized, authorizing: controller.authorizing)
    }

    private var selected: AirconElectricity.Room? {
        guard let building, let level, let room else { return nil }
        return .init(building: building, level: level, room: room)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                CampusBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        meterNote
                        if let bound = controller.room { currentBinding(bound) }
                        if controller.authorized && !controller.authorizing {
                            picker
                            Button("退出空调电授权", role: .destructive) {
                                Task { await controller.signOut() }
                            }
                            .font(.campus(13, .semibold))
                        } else {
                            authorization
                        }
                        HStack(spacing: 12) {
                            Link("「我i科大」App Store", destination: URL(string: "https://apps.apple.com/cn/app/id1119046005")!)
                            Link("学校用电说明", destination: URL(string: "https://hgc.haust.edu.cn/info/1050/9054.htm")!)
                        }
                        .font(.campus(13, .medium))
                    }
                    .padding(16)
                }
            }
            .navigationTitle("绑定宿舍空调电")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
            }
            .tint(theme.iris)
            .onChange(of: controller.authorized, initial: true) { _, authorized in
                if !authorized {
                    buildings = []
                    levels = []
                    rooms = []
                    building = nil
                    level = nil
                    room = nil
                }
                preferredRoom = controller.room
            }
            .task(id: load) { await loadOptions(load) }
        }
    }

    private var meterNote: some View {
        SurfaceCard(padding: 13) {
            VStack(alignment: .leading, spacing: 4) {
                Label("空调专用电表", systemImage: "air.conditioner")
                    .font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                Text("空调供电与照明、插座分开计费，请分别绑定。")
                    .font(.campus(12.5)).foregroundStyle(theme.slate)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func currentBinding(_ binding: AirconElectricity.Room) -> some View {
        SurfaceCard(padding: 14) {
            VStack(alignment: .leading, spacing: 8) {
                Text("当前绑定").font(.campus(12, .medium)).foregroundStyle(theme.grey)
                Text(controller.reading?.roomName ?? binding.name).font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                if let reading = controller.reading {
                    Text("\(reading.remaining, format: .number.precision(.fractionLength(0...2))) \(reading.unit)")
                        .font(.campus(18, .bold)).foregroundStyle(reading.remaining <= 30 ? theme.statusCharging : theme.iris)
                }
                if let issue = controller.error, issue != .signIn, !controller.loading {
                    Text(issue.localizedDescription).font(.campus(12)).foregroundStyle(theme.slate)
                }
                HStack {
                    Button("刷新读数") { Task { await controller.refresh() } }
                        .disabled(controller.loading || !controller.authorized || controller.authorizing)
                    Spacer()
                    Button("解除绑定", role: .destructive) {
                        controller.setRoom(nil)
                        preferredRoom = nil
                        dismiss()
                    }
                }
                .font(.campus(13, .semibold))
            }
        }
    }

    private var picker: some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("校区／园区").font(.campus(14, .medium)).foregroundStyle(theme.ink)
                    Spacer()
                    Text("河南科技大学").font(.campus(13)).foregroundStyle(theme.grey)
                }
                Divider()
                choice("楼栋", selection: building, items: buildings) { next in
                    guard building != next else { return }
                    preferredRoom = nil
                    building = next
                    level = nil
                    room = nil
                    levels = []
                    rooms = []
                }
                choice("楼层", selection: level, items: levels) { next in
                    guard level != next else { return }
                    preferredRoom = nil
                    level = next
                    room = nil
                    rooms = []
                }
                choice("房间", selection: room, items: rooms) { room = $0 }
                if loadingOptions {
                    ProgressView("正在读取宿舍选项…").font(.campus(12))
                } else if let optionsError {
                    Text(optionsError.localizedDescription).font(.campus(12)).foregroundStyle(theme.slate)
                    Button("重新加载") { retry += 1 }.buttonStyle(.bordered)
                } else if buildings.isEmpty || (building != nil && levels.isEmpty) || (level != nil && rooms.isEmpty) {
                    Text("该级暂无选项，请检查所选楼栋或楼层。").font(.campus(12)).foregroundStyle(theme.grey)
                }
                Button("保存宿舍") {
                    guard let selected else { return }
                    Haptics.light()
                    controller.setRoom(selected)
                    dismiss()
                }
                .buttonStyle(.borderedProminent)
                .disabled(selected == nil || loadingOptions)
            }
        }
    }

    private var authorization: some View {
        SurfaceCard(padding: 15) {
            VStack(alignment: .leading, spacing: 12) {
                Text("授权空调电查询").font(.campus(16, .bold)).foregroundStyle(theme.ink)
                Text("使用学校统一身份认证取得空调电查询会话。密码仅提交给学校认证服务，授权结果仅用于完美校园电表查询。")
                    .font(.campus(12.5)).foregroundStyle(theme.slate)
                TextField("学号或工号", text: $account)
                    #if os(iOS)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    #endif
                    .textFieldStyle(.roundedBorder)
                    .disabled(controller.authorizing)
                SecureField("统一身份认证密码", text: $password)
                    #if os(iOS)
                    .textContentType(.password)
                    #endif
                    .textFieldStyle(.roundedBorder)
                    .disabled(controller.authorizing)
                if let message = controller.authorizationMessage {
                    Text(message).font(.campus(12)).foregroundStyle(theme.statusFault)
                }
                if controller.authorizing {
                    ProgressView("正在授权…").font(.campus(12))
                } else {
                    Button("授权并读取楼栋") {
                        let selectedAccount = account
                        let secret = password
                        password = ""
                        Task { await controller.authorize(username: selectedAccount, password: secret) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(account.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
                }
            }
        }
    }

    private func choice(_ label: String, selection: AirconElectricity.Option?, items: [AirconElectricity.Option],
                        onSelect: @escaping (AirconElectricity.Option) -> Void) -> some View {
        HStack {
            Text(label).font(.campus(14, .medium)).foregroundStyle(theme.ink)
            Spacer()
            Menu {
                ForEach(items) { item in Button(item.name) { onSelect(item) } }
            } label: {
                Label(selection?.name ?? "请选择", systemImage: "chevron.up.chevron.down")
                    .font(.campus(13, .medium)).lineLimit(1)
            }
            .disabled(items.isEmpty)
            .accessibilityLabel(label)
            .accessibilityValue(selection?.name ?? "请选择")
        }
    }

    private func loadOptions(_ request: Load) async {
        guard request == load, request.authorized, !request.authorizing, !Task.isCancelled else { return }
        loadingOptions = true
        optionsError = nil
        do {
            let options = try await controller.options(request.query, reload: request.retry != 0)
            guard request == load, !Task.isCancelled else { return }
            loadingOptions = false
            switch request.query {
            case .buildings:
                buildings = options
                if let preferredRoom { building = options.first { $0.id == preferredRoom.building.id } }
            case .levels:
                levels = options
                level = options.first { $0.id == preferredRoom?.level.id } ?? (options.count == 1 ? options.first : nil)
            case .rooms:
                rooms = options
                room = options.first { $0.id == preferredRoom?.room.id }
                preferredRoom = nil
            case .reading: break
            }
        } catch {
            guard request == load, !Task.isCancelled else { return }
            optionsError = (error as? CampusPortalError) ?? .unexpected
            loadingOptions = false
        }
    }
}
