import SwiftUI
import Security
import CampusDesign

@MainActor
final class CampusSavedLogin {
    struct Credential: Codable {
        let username: String
        let password: String
    }

    static let shared = CampusSavedLogin()
    private let defaults = UserDefaults.standard
    private var renewal: [CampusPortal: Task<CampusPortalReader?, Never>] = [:]

    private init() {}

    private func query(_ portal: CampusPortal) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecUseDataProtectionKeychain as String: true,
         kSecAttrService as String: "top.qianze.campuscharge.portal-login",
         kSecAttrAccount as String: portal.rawValue]
    }

    private func lastAttemptKey(_ portal: CampusPortal) -> String { "campus.savedLogin.\(portal.rawValue).lastAttempt" }
    private func enabledKey(_ portal: CampusPortal) -> String { "campus.savedLogin.\(portal.rawValue).enabled" }

    private func read(_ portal: CampusPortal) -> Credential? {
        guard portal != .aircon else { return nil }
        var attributes = query(portal)
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(attributes as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        guard let credential = try? JSONDecoder().decode(Credential.self, from: data),
              !credential.username.isEmpty, !credential.password.isEmpty else { return nil }
        return credential
    }

    func credential(for portal: CampusPortal) -> Credential? {
        guard defaults.bool(forKey: enabledKey(portal)) else { return nil }
        return read(portal)
    }

    func hasCredential(_ portal: CampusPortal) -> Bool { credential(for: portal) != nil }

    func save(_ credential: Credential, for portal: CampusPortal) async -> Bool {
        guard portal != .aircon, !credential.username.isEmpty, !credential.password.isEmpty,
              let data = try? JSONEncoder().encode(credential) else { return false }
        await cancelRenewal(portal)
        let identity = query(portal)
        var values: [String: Any] = [kSecValueData as String: data,
                                     kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(identity as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            values.merge(identity) { current, _ in current }
            status = SecItemAdd(values as CFDictionary, nil)
        }
        if status == errSecSuccess {
            defaults.set(true, forKey: enabledKey(portal))
            defaults.removeObject(forKey: lastAttemptKey(portal))
        }
        return status == errSecSuccess
    }

    @discardableResult func remove(_ portal: CampusPortal) async -> Bool {
        defaults.removeObject(forKey: enabledKey(portal))
        await cancelRenewal(portal)
        let result = SecItemDelete(query(portal) as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { return false }
        defaults.removeObject(forKey: lastAttemptKey(portal))
        return true
    }

    func renew(_ portal: CampusPortal, whileAllowed: @escaping @MainActor () -> Bool = { true }) async -> Bool {
        await renewedReader(for: portal, whileAllowed: whileAllowed) != nil
    }

    func renewedReader(for portal: CampusPortal, whileAllowed: @escaping @MainActor () -> Bool = { true }) async -> CampusPortalReader? {
        guard whileAllowed() else { return nil }
        if let existing = renewal[portal] { return await existing.value }
        let key = lastAttemptKey(portal)
        let lastAttempt = defaults.object(forKey: key) as? Date ?? .distantPast
        guard !Task.isCancelled, Date().timeIntervalSince(lastAttempt) >= 15 * 60,
              let credential = credential(for: portal) else { return nil }
        defaults.set(Date(), forKey: key)
        let attempt = Task<CampusPortalReader?, Never> {
            let reader = CampusPortalReader(portal: portal)
            return await reader.renew(with: credential, whileAllowed: whileAllowed) ? reader : nil
        }
        renewal[portal] = attempt
        let result = await attempt.value
        renewal[portal] = nil
        if !attempt.isCancelled {
            CampusDiagnostics.shared.record(portal == .education ? .schoolRenewal : .studyRenewal, result != nil ? .succeeded : .signIn)
        }
        return Task.isCancelled ? nil : result
    }

    private func cancelRenewal(_ portal: CampusPortal) async {
        if let task = renewal[portal] {
            task.cancel()
            _ = await task.value
        }
    }
}

struct CampusSavedLoginSettings: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    let portal: CampusPortal
    @State private var username = ""
    @State private var password = ""
    @State private var busy = false
    @State private var message: String?
    @State private var filledAccount: String?
    let onSave: (String) -> Void

    var body: some View {
        NavigationStack {
            Form {
                Text("会话过期时尝试用你保存的账号续登。凭据仅保存在本机钥匙串，验证需要时仍使用官方登录页。")
                    .font(.campus(13)).foregroundStyle(theme.grey)
                TextField("账号", text: $username)
                    #if os(iOS)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled()
                SecureField("密码", text: $password)
                    #if os(iOS)
                    .textContentType(.password)
                    #endif
                Button("保存并启用自动续登") { save() }
                    .disabled(busy || username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
                if let message { Text(message).font(.campus(12)).foregroundStyle(theme.statusFault) }
            }
            .navigationTitle(portal == .education ? "教务自动续登" : "学习通自动续登")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }.disabled(busy)
                }
            }
            .interactiveDismissDisabled(busy)
            .tint(theme.iris)
            .onAppear {
                if username.isEmpty, let credential = CampusSavedLogin.shared.credential(for: portal) {
                    filledAccount = credential.username
                    username = credential.username
                    password = credential.password
                }
            }
            .onChange(of: username) { _, value in
                if let filledAccount, value != filledAccount {
                    password = ""
                    self.filledAccount = nil
                }
            }
        }
    }

    private func save() {
        busy = true
        let credential = CampusSavedLogin.Credential(username: username.trimmingCharacters(in: .whitespacesAndNewlines), password: password)
        Task {
            if await CampusSavedLogin.shared.save(credential, for: portal) {
                password = ""
                onSave("已启用自动续登")
                dismiss()
            } else {
                message = "暂时无法保存到系统钥匙串。"
            }
            busy = false
        }
    }
}
