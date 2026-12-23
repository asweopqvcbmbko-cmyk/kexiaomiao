import CampusCore
import CampusDesign
import SwiftUI
#if os(iOS)
import ImageIO
import PhotosUI
import UIKit
#endif

struct CampusFoodView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @State private var items = CampusFood.bundled
    @State private var category: CampusFood.Category?
    @State private var query = ""
    @State private var suggestion: CampusFood.Item?
    @State private var selected: CampusFood.Item?
    @State private var photo: URL?
    @State private var source = "内置目录"
    @State private var loading = false
    @State private var showSubmission = false

    private var filtered: [CampusFood.Item] {
        let keyword = query.trimmingCharacters(in: .whitespacesAndNewlines)
        return items.filter { item in
            (category == nil || item.category == category) && (keyword.isEmpty ||
                [item.name, item.area, item.address, item.recommend].compactMap { $0 }
                    .contains { $0.localizedCaseInsensitiveContains(keyword) })
        }
    }

    var body: some View {
        ZStack {
            CampusBackground()
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    SurfaceCard(padding: 14) {
                        VStack(alignment: .leading, spacing: 10) {
                            CampusSearchField(placeholder: "搜索店名、区域或推荐菜", text: $query)
                            Picker("分类", selection: $category) {
                                Text("全部").tag(nil as CampusFood.Category?)
                                ForEach(CampusFood.Category.allCases) { Text($0.title).tag(Optional($0)) }
                            }
                            HStack {
                                Button { draw() } label: { Label("随机抽一家", systemImage: "dice") }
                                    .buttonStyle(.borderedProminent)
                                    .disabled(filtered.isEmpty)
                                Button("美食投稿") { showSubmission = true }
                                    .buttonStyle(.bordered)
                                Spacer()
                            }
                        }
                    }
                    if let suggestion { foodRow(suggestion, suggested: true) }
                    Text("\(source) · \(filtered.count) 家").foregroundStyle(theme.grey).font(.campus(12))
                    ForEach(filtered) { foodRow($0) }
                    if filtered.isEmpty { EmptyCard(title: "没有匹配的美食", sub: "试试切换分类或清空关键词。", icon: .search) }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 28)
            }
            .campusPinnedHeader(bottom: 12) {
                CampusHeader(title: "今天吃什么", onBack: { dismiss() },
                             onRefresh: { Task { await refresh() } }, refreshing: loading)
            }
        }
        .task { await restore() }
        .onChange(of: category) { suggestion = nil }
        .onChange(of: query) { suggestion = nil }
        .sheet(item: $selected) { detail($0) }
        .sheet(isPresented: $showSubmission) { CampusFoodSubmissionView() }
    }

    private func draw() {
        let choices = filtered.filter { $0.id != suggestion?.id }
        suggestion = choices.randomElement() ?? filtered.first
    }

    private func foodRow(_ item: CampusFood.Item, suggested: Bool = false) -> some View {
        Button { selected = item } label: {
            SurfaceCard(padding: 14) {
                HStack(spacing: 10) {
                    if let image = item.photoURLs.first {
                        AsyncImage(url: image) { result in
                            if let image = result.image { image.resizable().scaledToFill() }
                            else { Color.clear.background(theme.chip) }
                        }
                        .frame(width: 60, height: 52)
                        .clipShape(.rect(cornerRadius: 10))
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.name).font(.campus(16, .semibold)).foregroundStyle(theme.ink)
                        Text(([suggested ? "抽签结果" : item.category.title] + [item.area, item.price].compactMap { $0 })
                            .filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    Spacer()
                    CampusIcon(.arrow, size: 14, color: theme.grey)
                }
            }
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private func detail(_ item: CampusFood.Item) -> some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(item.photoURLs, id: \.self) { url in
                        Button { photo = url } label: {
                            AsyncImage(url: url) { result in
                                if let image = result.image { image.resizable().scaledToFit() }
                                else if result.error != nil { Label("图片无法加载", systemImage: "photo") }
                                else { ProgressView() }
                            }
                            .frame(maxWidth: .infinity, minHeight: 80)
                        }
                        .buttonStyle(.plain)
                    }
                    ForEach(Array(([item.area, item.address, item.price, item.recommend, item.contributor?.name]
                        .compactMap { $0 } + (item.menu ?? []) + (item.reviews ?? [])).enumerated()), id: \.offset) { _, line in
                        if !line.isEmpty { Text(line).frame(maxWidth: .infinity, alignment: .leading) }
                    }
                }
                .padding(16)
            }
            .navigationTitle(item.name)
            .toolbar { Button("完成") { selected = nil } }
            .sheet(isPresented: Binding(get: { photo != nil }, set: { if !$0 { photo = nil } })) {
                if let photo {
                    VStack {
                        HStack { Spacer(); Button("完成") { self.photo = nil } }.padding()
                        Spacer()
                        AsyncImage(url: photo) { result in
                            if let image = result.image { image.resizable().scaledToFit() }
                            else if result.error != nil { Text("图片无法加载") }
                            else { ProgressView() }
                        }.accessibilityLabel("美食照片")
                        Spacer()
                    }
                }
            }
        }
    }

    private func restore() async {
        if let cached = await CacheStore.shared.load("food-catalog", as: CampusFood.Catalog.self) {
            items = CampusFood.merged(remote: cached.items)
            source = "上次同步"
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
            source = "云端目录"
            await CacheStore.shared.save("food-catalog", value: catalog)
        } catch {
            if !Task.isCancelled && source != "内置目录" { source = "上次同步" }
        }
    }
}

private struct CampusFoodSubmissionView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var area = ""
    @State private var author = ""
    @State private var price = ""
    @State private var address = ""
    @State private var recommendation = ""
    @State private var category = CampusFood.Category.offcampus
    @State private var spicy = "optional"
    @State private var confirmation = false
    @State private var submitting = false
    @State private var result: SubmissionResult?
    #if os(iOS)
    @State private var photoSelection: PhotosPickerItem?
    @State private var photoData: String?
    @State private var photoLoading = false
    #endif

    var body: some View {
        NavigationStack {
            Form {
                Section("店铺信息") {
                    TextField("店名", text: $name)
                    Picker("分类", selection: $category) {
                        ForEach(CampusFood.Category.allCases) { Text($0.title).tag($0) }
                    }
                    TextField("所在区域", text: $area)
                    TextField("详细地址（选填）", text: $address)
                    TextField("人均价格（选填）", text: $price)
                    TextField("推荐菜与说明（选填）", text: $recommendation, axis: .vertical)
                    Picker("辣度", selection: $spicy) {
                        Text("不辣").tag("mild")
                        Text("可选").tag("optional")
                        Text("偏辣").tag("spicy")
                    }
                }
                Section("投稿") {
                    TextField("公开署名（选填）", text: $author)
                    #if os(iOS)
                    PhotosPicker(selection: $photoSelection, matching: .images) {
                        Label(photoData == nil ? "添加照片（选填）" : "更换已选照片", systemImage: "photo")
                    }
                    if photoLoading { ProgressView("正在处理照片…") }
                    if photoSelection != nil {
                        Button("移除照片") { photoSelection = nil }
                    }
                    #endif
                    Button(submitting ? "正在提交…" : "提交审核") { confirmation = true }
                        .disabled(submitting || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ||
                                  area.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || processingPhoto)
                }
            }
            .navigationTitle("美食投稿")
            .toolbar { Button("关闭") { dismiss() }.disabled(submitting) }
            .confirmationDialog("将填写的信息发送给美食目录维护方？", isPresented: $confirmation, titleVisibility: .visible) {
                Button("确认提交") { Task { await submit() } }
            }
            .alert(item: $result) { item in
                Alert(title: Text(item.success ? "投稿已提交" : "暂时无法提交"), message: Text(item.message),
                      dismissButton: .default(Text("知道了"), action: { if item.success { dismiss() } }))
            }
            #if os(iOS)
            .task(id: photoSelection) { await loadPhoto() }
            #endif
        }
        .interactiveDismissDisabled(submitting)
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
        photoData = nil
        guard let selected = photoSelection else { photoLoading = false; return }
        photoLoading = true
        defer { if selected == photoSelection { photoLoading = false } }
        guard let data = try? await selected.loadTransferable(type: Data.self),
              !Task.isCancelled, selected == photoSelection else {
            if !Task.isCancelled, selected == photoSelection {
                result = SubmissionResult(success: false, message: "照片无法读取，可移除后重试。")
            }
            return
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 720
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let resized = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let jpeg = UIImage(cgImage: resized).jpegData(compressionQuality: 0.76) else {
            result = SubmissionResult(success: false, message: "照片无法读取，可移除后重试。")
            return
        }
        photoData = "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }
    #endif

    private func submit() async {
        struct Payload: Encodable {
            struct Author: Encodable { let name: String }
            let name: String
            let category: CampusFood.Category
            let area: String
            let address: String
            let price: String
            let recommend: String
            let spicy: String
            let photoDataUrl: String?
            let contributor: Author
        }
        struct Response: Decodable { let ok: Bool?; let message: String?; let error: String? }
        guard !submitting else { return }
        submitting = true
        defer { submitting = false }
        var attachment: String?
        #if os(iOS)
        attachment = photoData
        #endif
        let payload = Payload(name: name, category: category, area: area, address: address, price: price,
                              recommend: recommendation, spicy: spicy, photoDataUrl: attachment,
                              contributor: .init(name: author))
        do {
            var request = URLRequest(url: CampusFood.submissionEndpoint, timeoutInterval: 20)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(payload)
            let (data, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let answer = try? JSONDecoder().decode(Response.self, from: data)
            let ok = (200..<300).contains(status) && answer?.ok == true
            result = SubmissionResult(success: ok, message: answer?.message ?? answer?.error ??
                                      (ok ? "审核通过后将显示在目录中。" : "提交未确认，请稍后重试。"))
        } catch {
            result = SubmissionResult(success: false, message: "提交结果暂未确认，请检查网络。")
        }
    }

    private struct SubmissionResult: Identifiable {
        let id = UUID()
        let success: Bool
        let message: String
    }
}
