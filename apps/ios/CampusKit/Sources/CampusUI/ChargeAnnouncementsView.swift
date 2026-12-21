import SwiftUI
import CampusCore
import CampusDesign

struct ChargeAnnouncementsView: View {
    @Environment(\.theme) private var theme
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOverEnabled
    @State private var index = 0
    @State private var detail: ChargeContent.Announcement?
    let items: [ChargeContent.Announcement]

    var body: some View {
        if !items.isEmpty {
            VStack(spacing: 6) {
                #if os(iOS)
                TabView(selection: $index) {
                    ForEach(items.indices, id: \.self) { position in
                        card(items[position]).tag(position)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .frame(height: cardHeight)
                #else
                card(items[min(index, items.count - 1)])
                    .frame(height: cardHeight)
                #endif
                if items.count > 1 {
                    HStack(spacing: 0) {
                        ForEach(items.indices, id: \.self) { position in
                            Button { index = position } label: {
                                Capsule()
                                    .fill(index == position ? theme.iris : theme.outline)
                                    .frame(width: index == position ? 16 : 6, height: 6)
                                    .frame(minWidth: 26, minHeight: 28)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("第 \(position + 1) 条公告")
                            .accessibilityAddTraits(index == position ? .isSelected : [])
                        }
                    }
                }
            }
            .onChange(of: items) { _, _ in index = 0 }
            .task(id: canRotate ? index : nil) {
                guard canRotate else { return }
                do { try await Task.sleep(for: .milliseconds(6500)) } catch { return }
                withAnimation { index = (index + 1) % items.count }
            }
            .sheet(isPresented: Binding(get: { detail != nil }, set: { if !$0 { detail = nil } })) {
                if let detail {
                    ChargeNoticeDetail(title: detail.label, text: detail.title, image: detail.image, link: detail.link)
                }
            }
        }
    }

    private var canRotate: Bool {
        items.count > 1 && detail == nil && scenePhase == .active && !reduceMotion && !voiceOverEnabled
    }

    private var cardHeight: CGFloat { items.contains { $0.image != nil } ? 156 : 76 }

    private func card(_ item: ChargeContent.Announcement) -> some View {
        Button { detail = item } label: {
            VStack(alignment: .leading, spacing: 0) {
                if let url = item.image {
                    GeometryReader { geometry in
                        AsyncImage(url: url) { image in
                            image.resizable().scaledToFill()
                        } placeholder: { theme.chip }
                        .frame(width: geometry.size.width, height: geometry.size.height)
                        .clipped()
                    }
                }
                HStack(spacing: 8) {
                    Text(item.label).font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                    Text(item.title.isEmpty ? "查看配图" : item.title)
                        .font(.campus(14, .semibold)).foregroundStyle(theme.ink).lineLimit(2)
                    Spacer(minLength: 4)
                    Image(systemName: "chevron.right").font(.footnote).foregroundStyle(theme.grey)
                }
                .padding(12)
                .frame(minHeight: 48)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
            .background(theme.card, in: RoundedRectangle(cornerRadius: Radius.card))
            .clipShape(RoundedRectangle(cornerRadius: Radius.card))
        }
        .buttonStyle(.plain)
    }
}

struct ChargeNoticeDetail: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let title: String
    let text: String
    let image: URL?
    var link: URL? = nil

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if !text.isEmpty { Text(text).font(.campus(16)).foregroundStyle(theme.ink).textSelection(.enabled) }
                if let image {
                    AsyncImage(url: image) { phase in
                        if let graphic = phase.image {
                            graphic.resizable().scaledToFit()
                        } else if phase.error != nil {
                            Text("配图暂时无法加载").foregroundStyle(theme.grey)
                        } else {
                            ProgressView()
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                if let link { Link("打开链接", destination: link).foregroundStyle(theme.iris) }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .campusPinnedHeader { CampusHeader(title: title, onBack: { dismiss() }) }
        .background(theme.ground.ignoresSafeArea())
    }
}

struct ChargeSiteContentView: View {
    @Environment(\.theme) private var theme
    @State private var showingNotice = false
    let banner: ChargeContent.SiteBanner?
    let notice: ChargeContent.SiteNotice?

    var body: some View {
        if let banner {
            SurfaceCard(padding: 14) {
                VStack(alignment: .leading, spacing: 8) {
                    if let image = banner.image {
                        AsyncImage(url: image) { graphic in
                            graphic.resizable().scaledToFit()
                        } placeholder: { Color.clear.frame(height: 1) }
                    }
                    if !banner.title.isEmpty { Text(banner.title).font(.campus(15, .semibold)) }
                    if !banner.rate.isEmpty { Text(banner.rate).font(.campus(13)).foregroundStyle(theme.slate) }
                    if !banner.rateDetail.isEmpty {
                        Text("充电资费").font(.campus(15, .semibold))
                        Text(banner.rateDetail).font(.campus(13)).foregroundStyle(theme.slate)
                    }
                }
                .foregroundStyle(theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        if let notice {
            Button { showingNotice = true } label: {
                SurfaceCard(padding: 14) {
                    HStack {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(notice.title).font(.campus(15, .semibold)).foregroundStyle(theme.ink)
                            if !notice.text.isEmpty {
                                Text(notice.text).font(.campus(13)).foregroundStyle(theme.slate).lineLimit(2)
                            }
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(theme.grey)
                    }
                }
            }
            .buttonStyle(.plain)
            .sheet(isPresented: $showingNotice) {
                ChargeNoticeDetail(title: notice.title, text: notice.text, image: notice.image)
            }
        }
    }
}
