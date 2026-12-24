import CampusCore
import CampusDesign
import SwiftUI
#if os(iOS)
import CoreMotion
import ImageIO
import PhotosUI
import UIKit
#endif

struct CampusFoodView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("campus.food.favoriteIDs") private var saved = ""
    @AppStorage("campus.food.hiddenIDs") private var hidden = ""
    @State private var items = CampusFood.bundled
    @State private var privateItems: [CampusFood.Item] = []
    @State private var showHidden = false
    @State private var rerollAfterDismiss = false
    @State private var itemToRemove: CampusFood.Item?
    @State private var storageMessage = false
    @State private var category = Category.all
    @State private var noSpicy = false
    @State private var batch: [CampusFood.Item] = []
    @State private var rotation = 0.0
    @State private var spin: Task<Void, Never>?
    @State private var suggestion: CampusFood.Item?
    @State private var selected: CampusFood.Item?
    @State private var photo: URL?
    @State private var loading = false
    @State private var showSubmission = false
    @State private var showList = false
    @State private var query = ""

    private var canShake: Bool {
        scenePhase == .active && selected == nil && !showList && !showSubmission
    }

    private enum Category: String, CaseIterable {
        case all = "全部", canteen = "食堂", offcampus = "校外", delivery = "外卖饮", favorite = "收藏"

        func includes(_ kind: CampusFood.Category) -> Bool {
            switch self {
            case .all, .favorite: true
            case .canteen: kind == .canteen
            case .offcampus: [.offcampus, .wishlist].contains(kind)
            case .delivery: [.delivery, .drink, .dessert, .diy, .fitness, .quirky].contains(kind)
            }
        }
    }

    private var favorites: Set<String> { Set(saved.split(separator: "\n").map(String.init)) }

    private var hiddenIDs: Set<String> { Set(hidden.split(separator: "\n").map(String.init)) }
    private var allItems: [CampusFood.Item] { privateItems + items }

    private var candidates: [CampusFood.Item] {
        let ids = favorites
        let excluded = hiddenIDs
        return allItems.filter { !excluded.contains($0.id) && category.includes($0.category) && (!noSpicy || $0.spicy != "spicy") &&
            (category != .favorite || ids.contains($0.id)) }
    }

    private var categoryTitle: String {
        switch category {
        case .all: "全部美食"
        case .favorite: "收藏美食"
        default: category.rawValue
        }
    }

    var body: some View {
        ScrollViewReader { scroll in
            ScrollView {
                LazyVStack(spacing: 12) {
                    categoryBar.id("food-page-top")
                    spiceFilter
                    if showList {
                        catalog
                    } else {
                        wheelCard
                        if let suggestion { foodRow(suggestion, suggested: true) }
                    }
                }
                .padding(.horizontal, 16).padding(.bottom, 28)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: showList) { scroll.scrollTo("food-page-top", anchor: .top) }
        }
        .campusPinnedHeader {
            CampusHeader(title: "今天吃什么", sub: "\(categoryTitle) · \(candidates.count) 家",
                         onBack: { dismiss() }, refreshing: loading) {
                AnyView(HStack(spacing: 7) {
                    Button(showList ? "回转盘" : "全部榜单") { showList.toggle() }
                    .font(.campus(12, .bold))
                    .fixedSize()
                    .padding(8)
                    .background(theme.chip, in: Capsule())
                    .buttonStyle(.plain)
                    .disabled(spin != nil)
                    HeaderIconButton(icon: .refresh, label: "刷新美食目录", spinning: loading) {
                        Task { await refresh() }
                    }
                    .disabled(loading || spin != nil)
                    Button { showSubmission = true } label: {
                        Image(systemName: "plus").font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(theme.ink)
                            .frame(width: HeaderIconButton.diameter, height: HeaderIconButton.diameter)
                            .modifier(CampusGlassButtonSurface())
                    }
                    .buttonStyle(PressScaleButtonStyle()).accessibilityLabel("美食投稿")
                })
            }
        }
        .background { CampusBackground() }
        .task {
            if batch.isEmpty { reloadWheel() }
            await restore()
        }
        #if os(iOS)
        .task(id: canShake) { if canShake { await watchForShake() } }
        #endif
        .onChange(of: category) { reloadWheel() }
        .onChange(of: noSpicy) { reloadWheel() }
        .onChange(of: saved) { if category == .favorite { reloadWheel() } }
        .onChange(of: hidden) { reloadWheel() }
        .onDisappear { spin?.cancel(); spin = nil }
        .sheet(item: $selected, onDismiss: {
            if rerollAfterDismiss {
                rerollAfterDismiss = false
                showList = false
                draw()
            }
        }) { item in
            detail(item)
                #if os(iOS)
                .presentationDetents([.fraction(0.72), .large])
                .presentationCornerRadius(26)
                #endif
        }
        .sheet(isPresented: $showSubmission) {
            CampusFoodSubmissionView { item in try savePrivateItems([item] + privateItems) }
                #if os(iOS)
                .presentationDetents([.fraction(0.88), .large])
                .presentationCornerRadius(26)
                #endif
        }
        .confirmationDialog("删除这条本地私藏？", isPresented: Binding(
            get: { itemToRemove != nil }, set: { if !$0 { itemToRemove = nil } }
        ), presenting: itemToRemove) { item in
            Button("删除私藏", role: .destructive) {
                do { try savePrivateItems(privateItems.filter { $0.id != item.id }) }
                catch { storageMessage = true }
            }
        }
        .alert("暂时无法更新本地私藏", isPresented: $storageMessage) { Button("知道了", role: .cancel) {} }
    }

    private var spiceFilter: some View {
        Button { noSpicy.toggle() } label: {
            Text(noSpicy ? "✓ 不吃辣" : "不吃辣")
                .font(.campus(14, .semibold))
                .padding(.horizontal, 14).frame(minHeight: 34)
                .foregroundStyle(noSpicy ? theme.iris : theme.slate)
                .background(noSpicy ? theme.irisTint : theme.card, in: Capsule())
                .overlay { Capsule().strokeBorder(theme.grey.opacity(0.18)) }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(noSpicy ? .isSelected : [])
        .disabled(spin != nil)
        .frame(maxWidth: .infinity, alignment: .trailing)
    }

    private var categoryBar: some View {
        HStack(spacing: 2) {
            ForEach(Category.allCases, id: \.self) { tab in
                let active = category == tab
                Button { category = tab } label: {
                    Text(tab == .favorite ? "❤️收藏" : tab.rawValue)
                        .font(.campus(13, .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .foregroundStyle(active ? theme.iris : theme.slate)
                        .background(active ? theme.card : .clear, in: .rect(cornerRadius: 13))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(active ? .isSelected : [])
            }
        }
        .padding(4).background(theme.chip, in: .rect(cornerRadius: 16))
        .disabled(spin != nil)
    }

    private var wheelCard: some View {
        SurfaceCard(padding: 16) {
            VStack(spacing: 16) {
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(categoryTitle + "幸运转盘").font(.campus(17, .bold)).foregroundStyle(theme.ink)
                        Text("当前已装填 \(batch.count) / \(candidates.count) 家候选"+shakeHint)
                            .font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    Spacer(minLength: 0)
                    Button("换一批上盘") { reloadWheel() }
                        .font(.campus(12, .semibold)).padding(9)
                        .foregroundStyle(theme.ink)
                        .background(theme.chip, in: Capsule())
                        .buttonStyle(.plain)
                        .disabled(spin != nil || candidates.count <= 8)
                }
                if batch.isEmpty {
                    EmptyCard(title: "暂无候选", sub: "切换分类或在榜单收藏一家店。", icon: .search)
                } else {
                    wheel
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 7) {
                        ForEach(batch) { item in
                            Button { selected = item } label: {
                                Text(emoji(item.category) + " " + item.name)
                                    .font(.campus(12, .semibold)).foregroundStyle(theme.slate).lineLimit(1)
                                    .padding(.horizontal, 8).padding(.vertical, 7)
                                    .frame(maxWidth: .infinity)
                                    .background(theme.chip, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    Button(action: draw) {
                        Label(spin == nil ? "开始转「\(categoryTitle)」" : "正在转动…", systemImage: "dice")
                            .font(.campus(16, .bold)).foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(LinearGradient(colors: [theme.iris, .purple], startPoint: .leading,
                                                       endPoint: .trailing), in: Capsule())
                    }
                    .buttonStyle(PressScaleButtonStyle()).disabled(spin != nil)
                }
            }
        }
    }

    private var wheel: some View {
        GeometryReader { box in
            let side = min(box.size.width, box.size.height)
            let pitch = 2 * Double.pi / Double(batch.count)
            let palette: [Color] = [.yellow, .pink, .indigo, .mint, .orange, .cyan, .purple, .red]
            ZStack(alignment: .top) {
                ZStack {
                    Circle().strokeBorder(LinearGradient(colors: [theme.iris, .purple, .pink],
                                                         startPoint: .topLeading, endPoint: .bottomTrailing),
                                          lineWidth: side * 0.042)
                    Circle().fill(theme.card).padding(side * 0.040)
                    ForEach(Array(batch.enumerated()), id: \.element.id) { index, item in
                        let angle = (Double(index) + 0.5) * pitch - .pi / 2
                        Path { path in
                            let center = CGPoint(x: side / 2, y: side / 2)
                            path.move(to: center)
                            path.addArc(center: center, radius: side * 0.46,
                                        startAngle: .radians(angle - pitch / 2), endAngle: .radians(angle + pitch / 2),
                                        clockwise: false)
                            path.closeSubpath()
                        }
                        .fill(palette[index % palette.count].opacity(theme.isDark ? 0.50 : 0.21))
                        .overlay {
                            Path { path in
                                let center = CGPoint(x: side / 2, y: side / 2)
                                let border = angle - pitch / 2
                                path.move(to: center)
                                path.addLine(to: CGPoint(x: center.x + cos(border) * side * 0.46,
                                                         y: center.y + sin(border) * side * 0.46))
                            }
                            .stroke(theme.card, lineWidth: 2)
                        }
                        VStack(spacing: 4) {
                            Text(String(item.name.prefix(8))).font(.campus(11, .bold))
                                .lineLimit(1).minimumScaleFactor(0.65)
                            Text(emoji(item.category)).font(.system(size: 14))
                        }
                        .foregroundStyle(theme.ink)
                        .frame(width: side * 0.25)
                        .rotationEffect(.radians(angle + .pi / 2))
                        .position(x: side / 2 + cos(angle) * side * 0.31,
                                  y: side / 2 + sin(angle) * side * 0.31)
                    }
                    ForEach(0..<16) { index in
                        let angle = Double(index) * .pi / 8
                        Circle().fill(Color.yellow.opacity(0.68))
                            .frame(width: side * 0.016, height: side * 0.016)
                            .position(x: side / 2 + cos(angle) * side * 0.48,
                                      y: side / 2 + sin(angle) * side * 0.48)
                    }
                }
                .background {
                    Circle().fill(theme.card).padding(side * 0.039)
                }
                .overlay {
                    Circle().strokeBorder(.white.opacity(0.86), lineWidth: 2).padding(side * 0.04)
                        .allowsHitTesting(false)
                }
                .rotationEffect(.degrees(rotation))
                .accessibilityHidden(true)
                Button(action: draw) {
                    VStack(spacing: 2) {
                        Text("开吃").font(.campus(17, .bold))
                        Text("GO").font(.campus(10, .bold))
                    }
                    .foregroundStyle(.white)
                    .frame(width: side * 0.23, height: side * 0.23)
                    .background(LinearGradient(colors: [theme.iris, .purple], startPoint: .topLeading,
                                               endPoint: .bottomTrailing), in: Circle())
                    .overlay { Circle().strokeBorder(.white, lineWidth: 3) }
                    .shadow(color: theme.iris.opacity(0.28), radius: 4, y: 2)
                }
                .buttonStyle(.plain).disabled(spin != nil)
                .accessibilityLabel("转动美食转盘")
                .position(x: side / 2, y: side / 2)
                Image(systemName: "arrowtriangle.down.fill")
                    .font(.system(size: 22, weight: .bold)).foregroundStyle(theme.iris)
                    .padding(5).background(.white, in: Circle())
                    .offset(y: -7).accessibilityHidden(true)
                    .allowsHitTesting(false)
            }
            .frame(width: side, height: side)
            .frame(maxWidth: .infinity)
        }
        .aspectRatio(1, contentMode: .fit)
    }

    @ViewBuilder private var catalog: some View {
        let words = query.split(whereSeparator: \.isWhitespace)
        let blocked = allItems.filter { hiddenIDs.contains($0.id) }
        let results = (showHidden ? blocked : candidates).filter { item in
            guard !words.isEmpty else { return true }
            let description = [item.name, item.area, item.address, item.recommend].compactMap { $0 }
            let searchable = (description + (item.menu ?? []) + (item.reviews ?? [])).joined(separator: " ")
            return words.allSatisfy { searchable.localizedStandardContains(String($0)) }
        }
        TextField("搜店名、菜品、嘉园、菁园、龙翔街、洛宜路…", text: $query)
            .textFieldStyle(.plain)
            .font(.campus(14))
            .padding(.horizontal, 15).frame(minHeight: 45)
            .background(theme.card, in: .rect(cornerRadius: 15))
            .overlay { RoundedRectangle(cornerRadius: 15).strokeBorder(theme.grey.opacity(0.18)) }
            .accessibilityLabel("搜索美食")
        if !blocked.isEmpty || showHidden {
            Button(showHidden ? "返回正常榜单" : "管理已屏蔽（\(blocked.count) 家）") { showHidden.toggle() }
                .font(.campus(12, .semibold)).tint(theme.iris)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
        ForEach(results) { item in
            HStack {
                foodRow(item)
                    .contextMenu {
                        favoriteButton(item)
                        if privateItems.contains(where: { $0.id == item.id }) {
                            Button("删除私藏", systemImage: "trash", role: .destructive) { itemToRemove = item }
                        }
                    }
                if showHidden {
                    Button("恢复") { setHidden(item, false) }.font(.campus(12, .semibold))
                }
            }
        }
        if results.isEmpty {
            EmptyCard(title: category == .favorite && favorites.isEmpty ? "还没有收藏任何店铺" : "没有找到匹配的美食",
                      icon: .search)
        }
    }

    private func favoriteButton(_ item: CampusFood.Item) -> some View {
        let marked = favorites.contains(item.id)
        return Button { toggleFavorite(item) } label: {
            Image(systemName: marked ? "heart.fill" : "heart").foregroundStyle(theme.iris)
                .frame(minWidth: 44, minHeight: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(marked ? "取消收藏" : "收藏")
    }

    private func toggleFavorite(_ item: CampusFood.Item) {
        var ids = favorites
        if ids.contains(item.id) { ids.remove(item.id) } else { ids.insert(item.id) }
        saved = ids.sorted().joined(separator: "\n")
    }

    private func emoji(_ kind: CampusFood.Category) -> String {
        switch kind {
        case .canteen: "🍱"
        case .offcampus: "🍜"
        case .delivery: "🛵"
        case .drink: "🧋"
        case .wishlist: "✨"
        case .diy: "🍳"
        case .dessert: "🍨"
        case .fitness: "🥗"
        case .quirky: "🌶️"
        }
    }

    private func reloadWheel() {
        spin?.cancel()
        spin = nil
        suggestion = nil
        rotation = 0
        batch = Array(candidates.shuffled().prefix(8))
    }

    private func draw() {
        let alternatives = batch.indices.filter { batch[$0].id != suggestion?.id }
        guard spin == nil, let winner = alternatives.randomElement() ?? batch.indices.first else { return }
        let item = batch[winner]
        let angle = (Double(winner) + 0.5) * 360 / Double(batch.count)
        let target = (360 - angle - rotation.truncatingRemainder(dividingBy: 360) + 360)
            .truncatingRemainder(dividingBy: 360)
        suggestion = nil
        if reduceMotion {
            rotation += target
            suggestion = item
            selected = item
            return
        }
        withAnimation(.timingCurve(0.12, 0.68, 0.18, 1, duration: 2.6)) {
            rotation += 1440 + target
        }
        spin = Task {
            do { try await Task.sleep(for: .seconds(2.6)) } catch { return }
            suggestion = item
            selected = item
            spin = nil
            Haptics.light()
        }
    }

    private var shakeHint: String {
        #if os(iOS)
        " · 也可摇一摇"
        #else
        ""
        #endif
    }

    #if os(iOS)
    private func watchForShake() async {
        let motion = CMMotionManager()
        guard motion.isAccelerometerAvailable else { return }
        motion.accelerometerUpdateInterval = 0.055
        motion.startAccelerometerUpdates()
        defer { motion.stopAccelerometerUpdates() }
        var lastShake = ContinuousClock.now - .seconds(4)
        while !Task.isCancelled {
            do { try await Task.sleep(for: .milliseconds(65)) } catch { return }
            if canShake, let acceleration = motion.accelerometerData?.acceleration,
               acceleration.x * acceleration.x + acceleration.y * acceleration.y + acceleration.z * acceleration.z > 5.3,
               lastShake.duration(to: .now) > .seconds(3) {
                lastShake = .now
                draw()
            }
        }
    }
    #endif

    private func foodRow(_ item: CampusFood.Item, suggested: Bool = false) -> some View {
        let subtitle = [suggested ? "抽签结果" : nil, item.area ?? item.category.title, item.price,
                        item.contributor?.name.map { "by " + $0 }, item.recommend]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return Button { selected = item } label: {
            HStack(spacing: 13) {
                ZStack {
                    RoundedRectangle(cornerRadius: 13).fill(theme.chip)
                    Text(emoji(item.category)).font(.system(size: 25))
                    #if os(iOS)
                    if let bytes = item.localPhoto, let photo = UIImage(data: bytes) {
                        Image(uiImage: photo).resizable().scaledToFill()
                    }
                    #endif
                    if let image = item.photoURLs.first {
                        AsyncImage(url: image) { result in
                            if let image = result.image { image.resizable().scaledToFill() }
                        }
                    }
                }
                .frame(width: 58, height: 58)
                .clipShape(.rect(cornerRadius: 13))
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 5) {
                    Text(item.name).font(.campus(16, .bold)).foregroundStyle(theme.ink).lineLimit(1)
                    Text(subtitle).font(.campus(13)).foregroundStyle(theme.slate).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(14)
            .background(theme.card, in: .rect(cornerRadius: 17))
            .overlay { RoundedRectangle(cornerRadius: 17).strokeBorder(theme.grey.opacity(0.18)) }
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private func detailContents(_ item: CampusFood.Item) -> some View {
        let description = [item.address, item.recommend].compactMap { $0 }
        let lines = (description + (item.menu ?? []) + (item.reviews ?? [])).filter { !$0.isEmpty }
        return ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                detailCover(item)
                Text(item.name).font(.campus(21, .bold)).foregroundStyle(theme.ink)
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        if let area = item.area, !area.isEmpty { ChipLabel("📍 " + area) }
                        if let price = item.price, !price.isEmpty { ChipLabel(price) }
                        if let spicy = item.spicy {
                            ChipLabel(spicy == "mild" ? "不辣" : spicy == "spicy" ? "偏辣" : "微辣可选")
                        }
                    }
                }.scrollIndicators(.hidden)
                ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                    Text(line).font(.campus(15)).foregroundStyle(theme.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if item.photoURLs.count > 1 {
                    ScrollView(.horizontal) {
                        HStack {
                            ForEach(item.photoURLs.dropFirst(), id: \.self) { url in
                                Button { photo = url } label: {
                                    AsyncImage(url: url) { image in image.resizable().scaledToFill() }
                                    placeholder: { Color.clear }
                                        .frame(width: 64, height: 54).clipShape(.rect(cornerRadius: 8))
                                }.accessibilityLabel("查看实拍照片")
                            }
                        }
                    }.scrollIndicators(.hidden)
                }
            }.padding(.horizontal, 18).padding(.bottom, 12)
        }
    }

    private func detail(_ item: CampusFood.Item) -> some View {
        VStack(spacing: 0) {
            HStack {
                Text("🎉 就决定吃这家！").font(.campus(21, .bold)).foregroundStyle(theme.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                HeaderIconButton(icon: .close, label: "关闭美食详情") { selected = nil }
            }
            .padding(18)
            detailContents(item)
            HStack(spacing: 9) {
                CampusGlassAction("再转一次", icon: .refresh, fullWidth: true) {
                    rerollAfterDismiss = true
                    selected = nil
                }
                CampusGlassAction("就吃这家", prominent: true, fullWidth: true) { selected = nil }
            }.padding(18)
        }
        .background(theme.card)
        .sheet(item: Binding(get: { photo.map(FoodPhoto.init) }, set: { photo = $0?.url })) { photo in
            VStack {
                HStack {
                    Spacer()
                    HeaderIconButton(icon: .close, label: "关闭照片") { self.photo = nil }
                }.padding()
                Spacer()
                AsyncImage(url: photo.url) { result in
                    if let image = result.image { image.resizable().scaledToFit() }
                    else if result.error != nil { Text("图片无法加载") }
                    else { ProgressView() }
                }.accessibilityLabel("美食照片")
                Spacer()
            }
        }
    }

    private struct FoodPhoto: Identifiable {
        let url: URL
        var id: URL { url }
    }

    private func detailCover(_ item: CampusFood.Item) -> some View {
        ZStack {
            LinearGradient(colors: [Color(red: 1, green: 0.89, blue: 0.5),
                                    Color(red: 0.98, green: 0.66, blue: 0.71),
                                    Color(red: 0.75, green: 0.70, blue: 0.94)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            VStack(spacing: 7) {
                Text(emoji(item.category)).font(.system(size: 46))
                Text(item.category.title).font(.campus(15, .semibold)).foregroundStyle(Color.black.opacity(0.72))
            }
            .accessibilityHidden(true)
            #if os(iOS)
            if let data = item.localPhoto, let image = UIImage(data: data) {
                Image(uiImage: image).resizable().scaledToFit()
            }
            #endif
            if let url = item.photoURLs.first {
                Button { photo = url } label: {
                    AsyncImage(url: url) { result in
                        if let image = result.image { image.resizable().scaledToFit() }
                    }.frame(maxWidth: .infinity, maxHeight: .infinity)
                }.buttonStyle(.plain).accessibilityLabel("查看实拍照片")
            }
        }
        .frame(height: 196)
        .clipShape(.rect(cornerRadius: 19))
        .overlay(alignment: .top) {
            HStack(spacing: 7) {
                Text(item.category.title).font(.campus(12, .bold))
                    .padding(.horizontal, 9).padding(.vertical, 7)
                    .foregroundStyle(.white).background(.black.opacity(0.55), in: Capsule())
                Spacer()
                let marked = favorites.contains(item.id)
                coverAction(marked ? "heart.fill" : "heart", label: marked ? "取消收藏" : "收藏") { toggleFavorite(item) }
                let blocked = hiddenIDs.contains(item.id)
                coverAction(blocked ? "eye" : "eye.slash", label: blocked ? "恢复这家" : "屏蔽这家") {
                    setHidden(item, !blocked)
                    selected = nil
                }
            }.padding(10)
        }
    }

    private func coverAction(_ icon: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white).frame(width: 42, height: 42)
                .background(.black.opacity(0.56), in: Circle())
        }.buttonStyle(.plain).accessibilityLabel(label)
    }

    private func setHidden(_ item: CampusFood.Item, _ hide: Bool) {
        var ids = hiddenIDs
        if hide { ids.insert(item.id) } else { ids.remove(item.id) }
        hidden = ids.sorted().joined(separator: "\n")
    }

    private var privateFoodURL: URL {
        URL.applicationSupportDirectory.appending(path: "CampusFood/private-items.json")
    }

    private func savePrivateItems(_ updated: [CampusFood.Item]) throws {
        let url = privateFoodURL
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var localDirectory = directory
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try localDirectory.setResourceValues(values)
        try JSONEncoder().encode(updated).write(to: url, options: [.atomic])
        privateItems = updated
        reloadWheel()
    }

    private func restore() async {
        if let data = try? Data(contentsOf: privateFoodURL),
           let stored = try? JSONDecoder().decode([CampusFood.Item].self, from: data) {
            privateItems = stored
            if spin == nil { reloadWheel() }
        }
        if let cached = await CacheStore.shared.load("food-catalog", as: CampusFood.Catalog.self) {
            items = CampusFood.merged(remote: cached.items)
            if spin == nil { reloadWheel() }
        }
        await refresh()
    }

    private func refresh() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let request = URLRequest(url: CampusFood.endpoint, timeoutInterval: 10)
            let (data, response) = try await URLSession.shared.data(for: request)
            let catalog = try JSONDecoder().decode(CampusFood.Catalog.self, from: data)
            guard (response as? HTTPURLResponse)?.statusCode == 200, !catalog.items.isEmpty else {
                throw URLError(.badServerResponse)
            }
            try Task.checkCancellation()
            items = CampusFood.merged(remote: catalog.items)
            if spin == nil { reloadWheel() }
            await CacheStore.shared.save("food-catalog", value: catalog)
        } catch {
            // Keep the most recent usable catalog when refresh fails.
        }
    }
}

private struct CampusFoodSubmissionView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    let saveLocal: (CampusFood.Item) throws -> Void
    @State private var name = ""
    @State private var area = ""
    @State private var canteen = "开元 · 嘉园"
    @State private var author = ""
    @State private var avatar = "🐱"
    @State private var price = ""
    @State private var address = ""
    @State private var menu = ""
    @State private var recommendation = ""
    @State private var category = CampusFood.Category.canteen
    @State private var spicy = "optional"
    @State private var localOnly = false
    @State private var confirmation = false
    @State private var submitting = false
    @State private var result: SubmissionResult?
    @State private var photoData: Data?
    #if os(iOS)
    @State private var photoSelection: PhotosPickerItem?
    @State private var photoLoading = false
    @State private var showCamera = false
    #endif

    private let avatars = ["🐱", "🐶", "🦊", "🐼", "🐰", "🐻", "🍜", "🧋", "🍰", "🌶️"]
    private let canteens = ["开元 · 嘉园", "开元 · 菁园", "开元 · 乾园", "西苑食堂"]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("投稿食堂 / 推荐美食").font(.campus(21, .bold)).foregroundStyle(theme.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                HeaderIconButton(icon: .close, label: "关闭美食投稿") { dismiss() }.disabled(submitting)
            }.padding(17)
            ScrollView {
                VStack(spacing: 13) {
                    HStack(spacing: 6) {
                        choice("投稿全校（审核上架）", active: !localOnly) { localOnly = false }
                        choice("仅存本地私藏", active: localOnly) { localOnly = true }
                    }.padding(4).background(theme.chip, in: .rect(cornerRadius: 13))
                    basicInformation
                    dishInformation
                    if !localOnly { contributor }
                }
                .disabled(submitting)
                .padding(.horizontal, 17).padding(.bottom, 8)
            }.scrollDismissesKeyboard(.interactively)
            HStack(spacing: 9) {
                CampusGlassAction("取消") { dismiss() }.disabled(submitting)
                CampusGlassAction(submitting ? "正在提交…" : localOnly ? "保存到本地" : "提交审核",
                                  prominent: true, fullWidth: true) {
                    if localOnly { storePrivate() } else { confirmation = true }
                }
                .disabled(submitting || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || processingPhoto)
            }.padding(17)
        }
        .background(theme.card)
        .confirmationDialog("将填写的信息发送给美食目录维护方？", isPresented: $confirmation, titleVisibility: .visible) {
            Button("确认提交") { Task { await submit() } }
        }
        .alert(item: $result) { item in
            Alert(title: Text(item.title), message: Text(item.message),
                  dismissButton: .default(Text("知道了"), action: { if item.success { dismiss() } }))
        }
        .interactiveDismissDisabled(submitting)
        #if os(iOS)
        .task(id: photoSelection) { await loadPhoto() }
        .sheet(isPresented: $showCamera) {
            FoodCamera { image in
                if let image, let jpeg = image.jpegData(compressionQuality: 0.8) {
                    photoSelection = nil
                    setPhoto(jpeg)
                }
                showCamera = false
            }.ignoresSafeArea()
        }
        #endif
    }

    private var basicInformation: some View {
        formCard("基本信息", badge: localOnly ? "仅此设备" : "审核通过全校可见") {
            field("窗口名或店名 *", prompt: "如 嘉园二楼隆江猪脚饭", text: $name)
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 6) {
                    caption("分类")
                    Picker("分类", selection: $category) {
                        ForEach(CampusFood.Category.allCases) { Text($0.title).tag($0) }
                    }.labelsHidden().frame(maxWidth: .infinity, minHeight: 42)
                        .background(theme.card, in: .rect(cornerRadius: 10))
                }
                if category == .canteen {
                    VStack(alignment: .leading, spacing: 6) {
                        caption("所属食堂")
                        Picker("所属食堂", selection: $canteen) {
                            ForEach(canteens, id: \.self) { Text($0).tag($0) }
                        }.labelsHidden().frame(maxWidth: .infinity, minHeight: 42)
                            .background(theme.card, in: .rect(cornerRadius: 10))
                    }
                } else {
                    field("所在区域", prompt: "如 龙翔街", text: $area)
                }
            }
            if category == .offcampus || category == .delivery {
                field("详细地址（选填）", prompt: "街道或门牌", text: $address)
            }
            field("人均 / 价格（选填）", prompt: "如 12–15 元", text: $price)
            caption("辣度")
            HStack(spacing: 6) {
                choice("🍃 不辣", active: spicy == "mild") { spicy = "mild" }
                choice("🌶️ 微辣可选", active: spicy == "optional") { spicy = "optional" }
                choice("🔥 偏辣", active: spicy == "spicy") { spicy = "spicy" }
            }
        }
    }

    private var dishInformation: some View {
        formCard("菜品与实拍", badge: "选填") {
            field("推荐菜单（用逗号分隔）", prompt: "如 猪脚饭、卤蛋、免费例汤", text: $menu)
            field("推荐理由 / 避坑指南", prompt: "写一句口感、份量或点单技巧", text: $recommendation, multiline: true)
            #if os(iOS)
            caption("实拍图（菜单 / 窗口 / 菜品）")
            if let photoData, let image = UIImage(data: photoData) {
                Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 140)
                    .clipShape(.rect(cornerRadius: 10)).accessibilityLabel("已选实拍照片")
            }
            PhotosPicker(selection: $photoSelection, matching: .images) {
                Label(photoData == nil ? "点击选择实拍照片" : "更换实拍照片", systemImage: "square.and.arrow.up")
                    .font(.campus(14, .bold)).foregroundStyle(theme.iris)
                    .frame(maxWidth: .infinity, minHeight: 53)
                    .background(theme.card, in: .rect(cornerRadius: 11))
                    .overlay { RoundedRectangle(cornerRadius: 11).strokeBorder(theme.iris.opacity(0.35),
                                                                              style: StrokeStyle(dash: [3, 3])) }
            }.buttonStyle(.plain)
            HStack {
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button("拍照") { showCamera = true }.tint(theme.iris)
                }
                if photoSelection != nil || photoData != nil {
                    Button("移除照片", role: .destructive) { photoSelection = nil; photoData = nil }
                }
                if photoLoading { ProgressView().controlSize(.small) }
            }.font(.campus(12, .semibold))
            #endif
        }
    }

    private var contributor: some View {
        formCard("贡献者署名", badge: "审核通过后展示") {
            field("昵称 / ID（留空显示热心同学）", prompt: "如 开元干饭王", text: $author)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 39))], spacing: 7) {
                ForEach(avatars, id: \.self) { value in
                    choice(value, active: avatar == value) { avatar = value }
                }
            }
        }
    }

    private func caption(_ title: String) -> some View {
        Text(title).font(.campus(13, .bold)).foregroundStyle(theme.slate)
    }

    private func field(_ label: String, prompt: String, text: Binding<String>, multiline: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            caption(label)
            TextField(label, text: text, prompt: Text(prompt), axis: multiline ? .vertical : .horizontal)
                .textFieldStyle(.plain).font(.campus(14)).foregroundStyle(theme.ink)
                .lineLimit(multiline ? 2...5 : 1...1)
                .padding(11).frame(minHeight: 43)
                .background(theme.card, in: .rect(cornerRadius: 11))
                .overlay { RoundedRectangle(cornerRadius: 11).strokeBorder(theme.grey.opacity(0.15)) }
        }
    }

    private func choice(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.campus(13, .bold)).lineLimit(1).minimumScaleFactor(0.75)
                .foregroundStyle(active ? .white : theme.slate)
                .frame(maxWidth: .infinity, minHeight: 39)
                .background(active ? theme.iris : theme.card, in: .rect(cornerRadius: 10))
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
    }

    private func formCard<Content: View>(_ title: String, badge: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(title).font(.campus(16, .bold)).foregroundStyle(theme.ink)
                Spacer()
                Text(badge).font(.campus(12, .semibold)).foregroundStyle(theme.iris)
            }
            content()
        }.padding(13).background(theme.ground, in: .rect(cornerRadius: 15))
    }

    private var processingPhoto: Bool {
        #if os(iOS)
        photoLoading || (photoSelection != nil && photoData == nil)
        #else
        false
        #endif
    }

    #if os(iOS)
    private func loadPhoto() async {
        guard let selected = photoSelection else { photoLoading = false; return }
        photoData = nil
        photoLoading = true
        defer { if selected == photoSelection { photoLoading = false } }
        let data = try? await selected.loadTransferable(type: Data.self)
        guard !Task.isCancelled, selected == photoSelection else { return }
        setPhoto(data)
    }

    private func setPhoto(_ data: Data?) {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 720
        ]
        guard let data, let source = CGImageSourceCreateWithData(data as CFData, nil),
              let resized = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let jpeg = UIImage(cgImage: resized).jpegData(compressionQuality: 0.76) else {
            result = SubmissionResult(title: "照片无法读取", message: "请重新选择或移除照片。")
            return
        }
        photoData = jpeg
    }
    #endif

    private func clean(_ value: String) -> String { value.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var menuItems: [String] {
        Array(menu.split(whereSeparator: { ",，、\n".contains($0) })
            .map { clean(String($0)) }.filter { !$0.isEmpty }.prefix(12))
    }
    private var submittedArea: String {
        category == .canteen ? canteen : clean(area).isEmpty ? category.title : clean(area)
    }

    private func storePrivate() {
        let item = CampusFood.Item(name: clean(name), category: category, area: submittedArea, price: clean(price),
                                   spicy: spicy, recommend: clean(recommendation), address: clean(address),
                                   menu: menuItems, localPhoto: photoData)
        do { try saveLocal(item); dismiss() }
        catch { result = SubmissionResult(title: "暂时无法保存", message: "请检查本机可用空间后重试。") }
    }

    private func submit() async {
        struct Payload: Encodable {
            struct Author: Encodable { let name: String; let avatar: String }
            let name: String
            let category: CampusFood.Category
            let area: String
            let address: String
            let price: String
            let recommend: String
            let spicy: String
            let menu: [String]
            let photoDataUrl: String?
            let contributor: Author
        }
        struct Response: Decodable { let ok: Bool?; let message: String?; let error: String? }
        guard !submitting else { return }
        submitting = true
        defer { submitting = false }
        let attachment = photoData.map { "data:image/jpeg;base64," + $0.base64EncodedString() }
        let payload = Payload(name: clean(name), category: category, area: submittedArea, address: clean(address),
                              price: clean(price), recommend: clean(recommendation), spicy: spicy, menu: menuItems,
                              photoDataUrl: attachment, contributor: .init(name: clean(author).isEmpty ? "热心同学" : clean(author),
                                                                         avatar: avatar))
        do {
            var request = URLRequest(url: CampusFood.submissionEndpoint, timeoutInterval: 20)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(payload)
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let answer = try? JSONDecoder().decode(Response.self, from: data)
            let ok = (200..<300).contains(status) && answer?.ok == true
            result = SubmissionResult(title: ok ? "投稿已提交" : "暂时无法提交", success: ok, message: answer?.message ?? answer?.error ??
                                      (ok ? "审核通过后将显示在目录中。" : "提交未确认，请稍后重试。"))
        } catch {
            result = SubmissionResult(title: "暂时无法提交", message: "提交结果暂未确认，请检查网络。")
        }
    }

    private struct SubmissionResult: Identifiable {
        let id = UUID()
        let title: String
        var success = false
        let message: String
    }
}

#if os(iOS)
private struct FoodCamera: UIViewControllerRepresentable {
    let finish: (UIImage?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(finish: finish) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let finish: (UIImage?) -> Void
        init(finish: @escaping (UIImage?) -> Void) { self.finish = finish }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { finish(nil) }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo
                                   info: [UIImagePickerController.InfoKey: Any]) {
            finish(info[.originalImage] as? UIImage)
        }
    }
}
#endif
