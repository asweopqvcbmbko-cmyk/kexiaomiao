import SwiftUI
import CampusDesign

struct PickupCodeView: View {
    @Environment(\.theme) private var theme
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var dismiss
    @State private var unavailable: String?
    @State private var launching = false

    private struct Entry: Identifiable {
        let id: String
        let title: String
        let summary: String
        let badge: String
        let accent: String
        let urls: [String]
    }

    private static let entries = [
        Entry(id: "tb-id", title: "淘宝 / 菜鸟身份码", summary: "驿站扫码免开屏直达", badge: "淘", accent: "#ff5000", urls: [
            "taobao://m.taobao.com/tbopen/index.html?h5Url=https%3A%2F%2Fpages-fast.m.taobao.com%2Fwow%2Fz%2Funiapp%2F1011717%2Flast-mile-fe%2Fend-collect-platform%2Fidentity-code%3Fx-ssr%3Dtrue",
            "tbopen://m.taobao.com/tbopen/index.html?h5Url=https%3A%2F%2Fpages-fast.m.taobao.com%2Fwow%2Fz%2Funiapp%2F1011717%2Flast-mile-fe%2Fend-collect-platform%2Fidentity-code%3Fx-ssr%3Dtrue",
            "https://pages-fast.m.taobao.com/wow/z/uniapp/1011717/last-mile-fe/end-collect-platform/identity-code?x-ssr=true"
        ]),
        Entry(id: "pdd-id", title: "拼多多身份码", summary: "多多驿站一键亮码", badge: "拼", accent: "#e02e24", urls: [
            "pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE&entry_source=11&refer_page_name=login&refer_page_sn=10169",
            "pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE&entry_source=11",
            "pinduoduo://com.xunmeng.pinduoduo/mdkd/package",
            "https://m.pinduoduo.net/mdkd/package?entry_source=18&extra_params=from_wx_jump%3D1&p_channel=0"
        ]),
        Entry(id: "tb-orders", title: "淘宝待收货", summary: "物流与取件码", badge: "淘", accent: "#ff5000", urls: [
            "taobao://m.taobao.com/tbopen/index.html?action=ali.open.nav&h5Url=https%3A%2F%2Fh5.m.taobao.com%2Fawp%2Fmtb%2Folist.htm%3FtabCode%3DwaitConfirm",
            "tbopen://m.taobao.com/tbopen/index.html?action=ali.open.nav&h5Url=https%3A%2F%2Fh5.m.taobao.com%2Fawp%2Fmtb%2Folist.htm%3FtabCode%3DwaitConfirm",
            "https://h5.m.taobao.com/awp/mtb/olist.htm?tabCode=waitConfirm"
        ]),
        Entry(id: "pdd-orders", title: "拼多多待收货", summary: "订单与包裹", badge: "拼", accent: "#e02e24", urls: [
            "pinduoduo://com.xunmeng.pinduoduo/orders.html?status=wait_receive",
            "pinduoduo://com.xunmeng.pinduoduo/orders.html",
            "https://mobile.yangkeduo.com/orders.html"
        ]),
        Entry(id: "jd-orders", title: "京东订单", summary: "快递与签收", badge: "京", accent: "#e1251b", urls: [
            "openjd://virtual?params=%7B%22category%22%3A%22jump%22%2C%22des%22%3A%22orderlist%22%7D",
            "openapp.jdmobile://",
            "https://order.jd.com/center/list.action"
        ]),
        Entry(id: "dy-orders", title: "抖音订单", summary: "主版 / 极速版", badge: "抖", accent: "#111827", urls: [
            "snssdk1128://ecom_order_list",
            "snssdk2329://ecom_order_list"
        ]),
        Entry(id: "ks-orders", title: "快手订单", summary: "主版 / 极速版", badge: "快", accent: "#ff4906", urls: [
            "kwai://webview?url=https%3A%2F%2Fapp.kwaixiaodian.com%2Fpage%2Fkwaishop-trade-order-list-app%3FlayoutType%3D4%26hyId%3DkwaishopOrder",
            "ksnebula://webview?url=https%3A%2F%2Fapp.kwaixiaodian.com%2Fpage%2Fkwaishop-trade-order-list-app%3FlayoutType%3D4%26hyId%3DkwaishopOrder",
            "https://app.kwaixiaodian.com/page/kwaishop-trade-order-list-app?layoutType=4&hyId=kwaishopOrder"
        ]),
        Entry(id: "dw-orders", title: "得物订单", summary: "买家待收货", badge: "得", accent: "#00c2c7", urls: [
            "dewuapp://m.dewu.com/router/order/buyer/orderList?tabId=0",
            "https://m.dewu.com/"
        ])
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("取件快码").font(.campus(20, .bold)).foregroundStyle(theme.ink)
                            .accessibilityAddTraits(.isHeader)
                        Text("一键打开身份码 · 直达各平台待收货")
                            .font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    Spacer()
                    Button { dismiss() } label: {
                        CampusIcon(.close, size: 16, color: theme.slate)
                            .frame(width: 34, height: 34)
                            .background(theme.chip, in: Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("关闭取件快码")
                }

                LazyVGrid(columns: columns(2), spacing: 8) {
                    ForEach(Self.entries.prefix(2)) { entry in card(entry, prominent: true) }
                }
                LazyVGrid(columns: columns(3), spacing: 8) {
                    ForEach(Self.entries.dropFirst(2)) { entry in card(entry, prominent: false) }
                }
            }
            .padding(16)
        }
        .background(theme.ground)
        .disabled(launching)
        .alert("无法打开", isPresented: Binding(get: { unavailable != nil }, set: { if !$0 { unavailable = nil } })) {
            Button("知道了", role: .cancel) { unavailable = nil }
        } message: {
            Text("请在对应的 App 中打开「\(unavailable ?? "")」。")
        }
        #if os(iOS)
        .presentationDetents([.medium, .large])
        #endif
    }

    private func columns(_ count: Int) -> [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 8), count: count)
    }

    private func card(_ entry: Entry, prominent: Bool) -> some View {
        let color = Color(hex: entry.accent)
        return Button {
            Haptics.light()
            launching = true
            Task { await launch(entry) }
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                Text(entry.badge)
                    .font(.campus(prominent ? 17 : 13, .bold))
                    .frame(width: prominent ? 34 : 25, height: prominent ? 34 : 25)
                    .foregroundStyle(.white)
                    .background(color, in: RoundedRectangle(cornerRadius: Radius.thumb))
                    .accessibilityHidden(true)
                Text(entry.title).font(.campus(13, .bold)).foregroundStyle(theme.ink)
                Text(entry.summary).font(.campus(11)).foregroundStyle(theme.slate)
            }
            .frame(maxWidth: .infinity, minHeight: prominent ? 86 : 75, alignment: .topLeading)
            .padding(9)
            .background(color.opacity(theme.isDark ? 0.18 : 0.08),
                        in: RoundedRectangle(cornerRadius: Radius.picture))
        }
        .buttonStyle(PressScaleButtonStyle())
    }

    private func launch(_ entry: Entry) async {
        defer { launching = false }
        for url in entry.urls.compactMap(URL.init(string:)) {
            let accepted = await withCheckedContinuation { continuation in
                openURL(url) { continuation.resume(returning: $0) }
            }
            if accepted {
                dismiss()
                return
            }
        }
        unavailable = entry.title
    }
}
