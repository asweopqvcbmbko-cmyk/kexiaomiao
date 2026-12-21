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
                if items.count == 1 {
                    card(items[0]).frame(minHeight: cardHeight)
                } else {
                    #if os(iOS)
                    TabView(selection: $index) {
                        ForEach(items.indices, id: \.self) { position in
                            card(items[position]).tag(position)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                    .frame(height: cardHeight)
                    #else
                    card(items[min(index, items.count - 1)]).frame(minHeight: cardHeight)
                    #endif
                }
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
                guard canRotate else { return }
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
                HStack(spacing: 9) {
                    Text(item.label).font(.campus(12, .semibold)).foregroundStyle(theme.card)
                        .padding(.horizontal, 9).padding(.vertical, 6)
                        .background(theme.ink, in: RoundedRectangle(cornerRadius: 8))
                        .fixedSize(horizontal: true, vertical: false)
                    Text(item.title.isEmpty ? "查看配图" : item.title)
                        .font(.campus(15, .bold)).foregroundStyle(theme.ink).lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(item.link == nil ? "全文" : "查看")
                        .font(.campus(13)).foregroundStyle(theme.grey)
                        .fixedSize(horizontal: true, vertical: false)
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
            if banner.image != nil || !banner.title.isEmpty || !banner.rate.isEmpty {
                bannerCard(banner)
            }
            if !banner.rateDetail.isEmpty {
                SurfaceCard(padding: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("充电资费").font(.campus(17, .bold)).foregroundStyle(theme.ink)
                        lines(banner.rateDetail)
                    }
                }
            }
        }
        if let notice {
            SurfaceCard(padding: 16) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(notice.title).font(.campus(17, .bold)).foregroundStyle(theme.ink)
                    lines(notice.text)
                    if let image = notice.image {
                        Button { showingNotice = true } label: {
                            AsyncImage(url: image) { phase in
                                if let graphic = phase.image {
                                    graphic.resizable().scaledToFit()
                                } else if phase.error != nil {
                                    Text("查看须知配图").font(.campus(13)).foregroundStyle(theme.iris)
                                } else {
                                    ProgressView()
                                }
                            }
                            .frame(maxWidth: .infinity)
                            .frame(height: 126)
                            .background(theme.ground, in: RoundedRectangle(cornerRadius: 12))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("放大充电须知配图")
                    }
                }
            }
            .sheet(isPresented: $showingNotice) {
                ChargeNoticeDetail(title: notice.title, text: "", image: notice.image)
            }
        }
    }

    private func bannerCard(_ banner: ChargeContent.SiteBanner) -> some View {
        SurfaceCard(padding: 0) {
            if let image = banner.image {
                theme.chip
                    .aspectRatio(3.35, contentMode: .fit)
                    .overlay {
                        GeometryReader { geometry in
                            AsyncImage(url: image) { graphic in
                                graphic.resizable().scaledToFill()
                            } placeholder: { theme.chip }
                            .frame(width: geometry.size.width, height: geometry.size.height)
                            .clipped()
                        }
                    }
                    .overlay(alignment: .bottom) {
                        bannerCaption(banner)
                            .padding(.horizontal, 14).padding(.top, 22).padding(.bottom, 12)
                            .background(LinearGradient(colors: [theme.card.opacity(0), theme.card],
                                                       startPoint: .top, endPoint: .bottom))
                    }
            } else {
                bannerCaption(banner).padding(14)
            }
        }
    }

    private func bannerCaption(_ banner: ChargeContent.SiteBanner) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(banner.title).font(.campus(14, .bold)).frame(maxWidth: .infinity, alignment: .leading)
            Text(banner.rate).font(.campus(14)).multilineTextAlignment(.trailing)
        }
        .foregroundStyle(theme.ink)
    }

    private func lines(_ text: String) -> some View {
        let rows = text.split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        return VStack(alignment: .leading, spacing: 8) {
            ForEach(rows.indices, id: \.self) { index in
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text("•").accessibilityHidden(true)
                    Text(rows[index]).fixedSize(horizontal: false, vertical: true)
                }
                .font(.campus(14)).foregroundStyle(theme.ink)
            }
        }
    }
}
