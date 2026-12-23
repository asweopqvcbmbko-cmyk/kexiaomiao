import SwiftUI
import CampusDesign
import CampusCore

@MainActor
final class CampusReleaseController: ObservableObject {
    static let automaticKey = "campus.releases.automatic"
    static var installedNumber: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? CampusReleaseManifest.portBaseline
    }
    static var installedVersion: String { "v" + installedNumber }

    struct Notice {
        enum Channel { case upstream, appStore(URL), selfSign(URL) }
        let id: String
        let title: String
        let message: String
        let channel: Channel
    }

    @Published private(set) var manifest: CampusReleaseManifest?
    @Published private(set) var checking = false
    @Published private(set) var checkedAt: Date?
    @Published private(set) var errorMessage: String?
    @Published private(set) var storeRelease: CampusAppStoreRelease?
    @Published private(set) var storeChecked = false
    @Published private(set) var storeError = false
    @Published private(set) var selfSignRelease: CampusSelfSignRelease?
    @Published private(set) var selfSignCheckedAt: Date?
    @Published private(set) var selfSignError = false

    let selfSignBuild = CampusSelfSignBuild(bundle: .main)

    var selfSignUpdate: CampusSelfSignRelease? {
        guard let selfSignBuild, let release = selfSignRelease, release.isNewer(than: selfSignBuild) else { return nil }
        return release
    }

    var updateAvailable: Bool {
        selfSignUpdate != nil || storeUpdate != nil || (selfSignBuild == nil && manifest?.hasNewUpstreamRelease == true)
    }

    var storeUpdate: CampusAppStoreRelease? {
        guard selfSignBuild == nil else { return nil }
        return storeRelease.flatMap { $0.isNewer(than: Self.installedNumber) ? $0 : nil }
    }

    private let defaults: UserDefaults
    private static let snapshotKey = "campus.releases.snapshot"
    private static let checkedKey = "campus.releases.checkedAt"
    private static let reminderKey = "campus.releases.lastReminder"
    private static let storeKey = "campus.releases.appStore"
    private static let storeReminderKey = "campus.releases.lastStoreReminder"
    private static let selfSignReminderKey = "campus.releases.lastSelfSignReminder"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        manifest = defaults.data(forKey: Self.snapshotKey).flatMap { try? CampusReleaseManifest.parse($0) }
        checkedAt = defaults.object(forKey: Self.checkedKey) as? Date
        if let data = defaults.data(forKey: Self.storeKey),
           let release = try? JSONDecoder().decode(CampusAppStoreRelease.self, from: data),
           release.bundleId == Bundle.main.bundleIdentifier {
            storeRelease = release
        }
    }

    func checkOnLaunch() async -> Notice? {
        if defaults.object(forKey: Self.automaticKey) as? Bool == false { return nil }
        let upstreamDue = manifest == nil || checkedAt.map({ Date().timeIntervalSince($0) >= 3600 }) != false
        let selfSignDue = selfSignBuild != nil && selfSignCheckedAt.map({ Date().timeIntervalSince($0) >= 900 }) != false
        if upstreamDue || selfSignDue { await check(upstream: upstreamDue, selfSign: selfSignDue) }
        guard !checking, !Task.isCancelled else { return nil }
        if let update = selfSignUpdate, !selfSignError,
           defaults.string(forKey: Self.selfSignReminderKey) != update.reminderID {
            let message = update.version == Self.installedNumber
                ? "v\(update.version) 的自签安装包已更新。下载后可用原 Apple 账号在 AltStore 覆盖安装。"
                : "科小喵 iOS v\(update.version) 的自签安装包已发布。下载后可在 AltStore 安装。"
            return Notice(id: update.reminderID, title: "iOS 自签包有更新", message: message, channel: .selfSign(update.url))
        }
        if let update = storeUpdate, defaults.string(forKey: Self.storeReminderKey) != update.version {
            return Notice(id: update.version, title: "iOS 有新版本", message: "科小喵 iOS v\(update.version) 已在 App Store 发布。", channel: .appStore(update.url))
        }
        guard selfSignBuild == nil, let manifest, manifest.hasNewUpstreamRelease,
              defaults.string(forKey: Self.reminderKey) != manifest.stable.tag else { return nil }
        return Notice(id: manifest.stable.tag, title: "上游有新版本", message: "科小喵 \(manifest.stable.tag) 已发布，更新说明可在软件更新页查看。", channel: .upstream)
    }

    func markReminded(_ notice: Notice) {
        let key: String
        switch notice.channel {
        case .upstream: key = Self.reminderKey
        case .appStore: key = Self.storeReminderKey
        case .selfSign: key = Self.selfSignReminderKey
        }
        defaults.set(notice.id, forKey: key)
    }

    func check(upstream: Bool = true, selfSign: Bool = true) async {
        guard !checking else { return }
        checking = true
        defer { checking = false }
        async let distribution: Void = checkDistribution(upstream: upstream, selfSign: selfSign)
        if upstream { await checkUpstream() }
        await distribution
    }

    private func checkUpstream() async {
        errorMessage = nil
        do {
            let (fresh, data) = try await CampusReleaseManifest.fetch()
            try Task.checkCancellation()
            let date = Date()
            manifest = fresh
            checkedAt = date
            defaults.set(data, forKey: Self.snapshotKey)
            defaults.set(date, forKey: Self.checkedKey)
            CampusDiagnostics.shared.record(.updates, .succeeded)
        } catch {
            if !Task.isCancelled {
                errorMessage = "暂时无法检查版本，请稍后重试。"
                CampusDiagnostics.shared.record(.updates, .failed)
            }
        }
    }

    private func checkDistribution(upstream: Bool, selfSign: Bool) async {
        if let build = selfSignBuild {
            guard selfSign else { return }
            do {
                let release = try await CampusSelfSignRelease.latest(for: build)
                try Task.checkCancellation()
                selfSignRelease = release
                selfSignCheckedAt = .now
                selfSignError = false
            } catch {
                if !Task.isCancelled {
                    selfSignCheckedAt = .now
                    selfSignError = true
                }
            }
        } else if upstream {
            await checkAppStore()
        }
    }

    private func checkAppStore() async {
        #if os(iOS)
        guard let bundleID = Bundle.main.bundleIdentifier else { return }
        storeError = false
        do {
            let release = try await CampusAppStoreRelease.lookup(bundleID: bundleID)
            try Task.checkCancellation()
            storeRelease = release
            storeChecked = true
            defaults.set(release.flatMap { try? JSONEncoder().encode($0) }, forKey: Self.storeKey)
        } catch {
            if !Task.isCancelled { storeError = true }
        }
        #endif
    }
}

struct CampusUpdatesView: View {
    @Environment(\.theme) private var theme
    @ObservedObject var updates: CampusReleaseController
    var checkOnOpen = false
    @AppStorage(CampusReleaseController.automaticKey) private var automatic = true
    @State private var expanded: Set<String> = []

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            SurfaceCard(radius: 20, padding: 16) {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 12) {
                        AppIconView().frame(width: 48, height: 48).clipShape(RoundedRectangle(cornerRadius: 12))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("科小喵").font(.campus(19, .bold)).foregroundStyle(theme.ink)
                            Text("iOS \(CampusReleaseController.installedVersion) · 移植基线 v\(CampusReleaseManifest.portBaseline)")
                                .font(.campus(12)).foregroundStyle(theme.grey)
                        }
                    }
                    Divider()
                    #if os(iOS)
                    if updates.selfSignBuild != nil {
                        selfSignStatus
                    } else if let release = updates.storeRelease {
                        HStack {
                            Text(updates.storeUpdate == nil ? "App Store 版本" : "iOS 有可用更新")
                                .foregroundStyle(theme.ink)
                            Spacer()
                            Link("v\(release.version) · 打开 App Store", destination: release.url).foregroundStyle(theme.iris)
                        }
                        .font(.campus(13, .semibold))
                        if let notes = updates.storeUpdate?.releaseNotes, !notes.isEmpty {
                            Text(notes).font(.campus(12)).foregroundStyle(theme.grey).textSelection(.enabled)
                        }
                    } else if updates.storeChecked {
                        Text("此 iOS 版本尚无 App Store 发布记录").font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    if updates.storeError { Text("暂时无法检查 App Store。").font(.campus(12)).foregroundStyle(theme.statusFault) }
                    #endif
                    if let manifest = updates.manifest {
                        HStack {
                            Text(manifest.hasNewUpstreamRelease ? "上游有新版本" : "上游最新正式版")
                            Spacer()
                            Text(manifest.stable.tag).foregroundStyle(theme.iris)
                        }
                        .font(.campus(14, .semibold)).foregroundStyle(theme.ink)
                    }
                    if let error = updates.errorMessage {
                        Text(error).font(.campus(12)).foregroundStyle(theme.statusFault)
                    }
                    if let checkedAt = updates.checkedAt {
                        Text("上次检查 \(checkedAt.formatted(date: .abbreviated, time: .shortened))")
                            .font(.campus(12)).foregroundStyle(theme.grey)
                    }
                    Button {
                        Task { await updates.check() }
                    } label: {
                        HStack(spacing: 8) {
                            if updates.checking { ProgressView().tint(.white).controlSize(.small) }
                            Text(updates.checking ? "正在检查更新…" : "立即检查更新")
                        }
                        .font(.campus(14, .semibold)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, minHeight: 42)
                        .background(theme.iris, in: RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(PressScaleButtonStyle())
                    .disabled(updates.checking)
                }
            }
            SurfaceCard(radius: 16, padding: 14) {
                Toggle("自动检查更新", isOn: $automatic)
                    .font(.campus(14, .semibold)).foregroundStyle(theme.ink).tint(theme.iris)
            }
            if let manifest = updates.manifest {
                Text("更新说明").font(.campus(16, .bold)).foregroundStyle(theme.ink)
                releaseCard(manifest.stable, initiallyOpen: true)
                let previous = manifest.history.filter { $0.id != manifest.stable.id }
                if !previous.isEmpty {
                    Text("历史版本").font(.campus(16, .bold)).foregroundStyle(theme.ink)
                    ForEach(previous) { releaseCard($0, initiallyOpen: false) }
                }
            }
            Link("查看 GitHub 发布记录", destination: CampusReleaseManifest.releasesURL)
                .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
        }
        .task {
            if checkOnOpen || updates.manifest == nil { await updates.check() }
            else if updates.selfSignBuild != nil, updates.selfSignCheckedAt == nil {
                await updates.check(upstream: false)
            }
        }
    }

    @ViewBuilder private var selfSignStatus: some View {
        if let update = updates.selfSignUpdate {
            Text(update.version == CampusReleaseController.installedNumber
                 ? "iOS 自签包已更新 · v\(update.version)" : "iOS 自签新版 · v\(update.version)")
                .font(.campus(14, .semibold)).foregroundStyle(theme.ink)
            Link(destination: update.url) {
                Label("下载新版 IPA", systemImage: "arrow.down.circle")
                    .font(.campus(14, .semibold)).foregroundStyle(theme.iris)
            }
            Text("下载到「文件」后，用原 Apple 账号在 AltStore 中覆盖安装。")
                .font(.campus(12)).foregroundStyle(theme.grey)
        } else if updates.selfSignCheckedAt != nil, !updates.selfSignError {
            Text(updates.selfSignRelease == nil ? "暂未找到可用的 iOS 自签 IPA" : "iOS 自签 IPA 已是最新")
                .font(.campus(13)).foregroundStyle(theme.grey)
        }
        if updates.selfSignError {
            Text("暂时无法检查 GitHub IPA，请稍后重试。")
                .font(.campus(12)).foregroundStyle(theme.statusFault)
        }
    }

    private func releaseCard(_ release: CampusReleaseManifest.Release, initiallyOpen: Bool) -> some View {
        SurfaceCard(radius: 15, padding: 13) {
            DisclosureGroup(isExpanded: Binding(get: { initiallyOpen != expanded.contains(release.id) }, set: { value in
                if value == initiallyOpen { expanded.remove(release.id) } else { expanded.insert(release.id) }
            })) {
                VStack(alignment: .leading, spacing: 10) {
                    if let date = release.publishedAt?.prefix(10), !date.isEmpty {
                        Text(String(date)).font(.campus(11)).foregroundStyle(theme.grey)
                    }
                    Text(release.notes).font(.campus(13)).foregroundStyle(theme.ink)
                        .lineSpacing(4).textSelection(.enabled)
                    Link("打开发布页", destination: release.url)
                        .font(.campus(12, .semibold)).foregroundStyle(theme.iris)
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
            } label: {
                HStack {
                    Text(release.tag).font(.campus(14, .bold)).foregroundStyle(theme.ink)
                    Spacer()
                    Text(release.channel == "stable" ? "正式版" : "测试版")
                        .font(.campus(11, .semibold)).foregroundStyle(theme.grey)
                }
            }
            .tint(theme.iris)
        }
    }
}
