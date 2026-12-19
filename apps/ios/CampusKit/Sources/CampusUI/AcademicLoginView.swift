import SwiftUI
import CampusDesign

struct AcademicLoginView: View {
    @Environment(\.theme) private var theme
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var controller: AcademicController
    @State private var account = ""
    @State private var password = ""
    @State private var showsPassword = false
    @State private var remember = false
    @State private var submitting = false
    @State private var message: String?
    @State private var hasExistingSession = false
    @State private var request: Task<Void, Never>?
    @State private var portal: CampusPortalDestination?
    @State private var webReader: CampusPortalReader?
    @State private var existingReader: CampusPortalReader?

    var body: some View {
        ZStack(alignment: .top) {
            CampusBackground()
            RadialGradient(colors: [theme.iris.opacity(theme.isDark ? 0.17 : 0.10), .clear],
                           center: .top, startRadius: 0, endRadius: 296)
                .ignoresSafeArea().allowsHitTesting(false)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    HStack {
                        Button {
                            request?.cancel()
                            dismiss()
                        } label: {
                            Image(systemName: "arrow.left").font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(theme.ink).frame(width: 44, height: 44)
                                .background(theme.card, in: RoundedRectangle(cornerRadius: 15))
                        }
                        .buttonStyle(PressScaleButtonStyle())
                        .accessibilityLabel("返回")
                        Spacer()
                        Text("教务系统统一认证").font(.campus(13, .bold)).foregroundStyle(theme.iris)
                            .padding(.horizontal, 14).padding(.vertical, 9)
                            .background(theme.card, in: Capsule())
                    }
                    Text("登录教务").font(.campus(28, .bold)).foregroundStyle(theme.ink)
                        .padding(.top, 28)
                        .accessibilityAddTraits(.isHeader)
                    form
                }
                .padding(.top, 12).padding(.horizontal, 21).padding(.bottom, 32)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .sheet(item: $portal, onDismiss: finishWeb) { destination in
            CampusPortalSheet(destination: destination, onServiceReturn: { webReader = $0 })
        }
        .onDisappear { request?.cancel() }
    }

    private var form: some View {
        SurfaceCard(radius: 20, padding: 17) {
            VStack(alignment: .leading, spacing: 16) {
                fieldLabel("学号 / 工号")
                TextField("学号 / 工号", text: $account, prompt: Text(""))
                    #if os(iOS)
                    .textContentType(.username).textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled().modifier(LoginInputSurface())
                    .accessibilityLabel("学号 / 工号")
                    .accessibilityIdentifier("academic-account")
                fieldLabel("密码")
                HStack(spacing: 8) {
                    Group {
                        if showsPassword { TextField("密码", text: $password, prompt: Text("")) }
                        else { SecureField("密码", text: $password, prompt: Text("")) }
                    }
                    #if os(iOS)
                    .textContentType(.password).textInputAutocapitalization(.never)
                    #endif
                    .autocorrectionDisabled().modifier(LoginInputSurface())
                    .accessibilityLabel("密码")
                    .accessibilityIdentifier("academic-password")
                    Button(showsPassword ? "隐藏" : "显示") { showsPassword.toggle() }
                        .font(.campus(14, .bold)).foregroundStyle(theme.iris)
                        .frame(width: 57, height: 48)
                        .background(theme.chip, in: RoundedRectangle(cornerRadius: 12))
                        .buttonStyle(PressScaleButtonStyle())
                }
                HStack(alignment: .center, spacing: 10) {
                    Toggle("记住密码", isOn: $remember).labelsHidden().tint(theme.iris)
                    Text("记住密码（本机钥匙串加密保存，支持自动续登）")
                        .font(.campus(13, .semibold)).foregroundStyle(theme.grey)
                        .accessibilityHidden(true)
                }
                .padding(.vertical, 4)
                if let message { Text(message).font(.campus(13)).foregroundStyle(theme.statusFault) }
                if hasExistingSession {
                    Button("使用当前已登录账号") { verifyWebSession(using: existingReader, switchingAccount: false) }
                        .font(.campus(13, .semibold)).foregroundStyle(theme.iris)
                        .disabled(submitting)
                }
                Button(action: submit) {
                    HStack(spacing: 7) {
                        if submitting { ProgressView().tint(.white).controlSize(.small) }
                        Text(submitting ? "正在登录…" : "登录").font(.campus(16, .bold))
                    }
                    .foregroundStyle(.white).frame(maxWidth: .infinity, minHeight: 49)
                    .background(theme.iris, in: Capsule())
                    .shadow(color: theme.iris.opacity(0.24), radius: 9, y: 5)
                }
                .buttonStyle(PressScaleButtonStyle())
                .disabled(submitting)
                .padding(.top, 13)
                Button {
                    openSchoolPage()
                } label: {
                    Text("在统一身份认证页手动登录").font(.campus(14, .bold)).foregroundStyle(theme.ink)
                        .frame(maxWidth: .infinity, minHeight: 45)
                        .background(theme.chip, in: Capsule())
                }
                .buttonStyle(PressScaleButtonStyle())
                .disabled(submitting)
            }
        }
    }

    private func fieldLabel(_ label: String) -> some View {
        Text(label).font(.campus(14, .semibold)).foregroundStyle(theme.grey).padding(.bottom, -7)
    }

    private func submit() {
        let user = account.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !user.isEmpty, !password.isEmpty else { message = "请输入学号或工号和密码。"; return }
        let credential = CampusSavedLogin.Credential(username: user, password: password)
        let shouldRemember = remember
        submitting = true
        message = nil
        hasExistingSession = false
        existingReader = nil
        request = Task {
            defer { submitting = false }
            let reader = CampusPortalReader(portal: .education)
            let result = await reader.authenticate(with: credential)
            guard !Task.isCancelled else { return }
            switch result {
            case .authenticated:
                await controller.loginFinished(using: reader)
                guard !Task.isCancelled else { return }
                guard controller.connected else {
                    message = controller.message ?? "学校已完成认证，但教务系统还未建立会话。"
                    return
                }
                let saved = shouldRemember ? await CampusSavedLogin.shared.save(credential, for: .education)
                    : await CampusSavedLogin.shared.remove(.education)
                password = ""
                if !saved && shouldRemember { message = "已登录，系统钥匙串暂时无法保存密码。" }
                else { dismiss() }
            case .existingSession:
                existingReader = reader
                hasExistingSession = true
                message = "学校已有登录会话。可继续使用当前账号，或打开学校页面切换账号。"
            case .verificationRequired:
                message = "学校需要额外验证，请在官方页面完成后点「同步并返回」。"
                openSchoolPage(using: reader)
            case .rejected:
                message = "学校未接受账号或密码，请核对学工号和统一身份认证密码。"
            case .restricted:
                message = "学校暂时限制了登录请求，请稍后再试。"
            case .network:
                message = "连接学校登录服务超时或中断，请检查网络后重试。"
            case .unavailable:
                message = "暂时无法读取学校登录表单，请在官方页面登录。"
            case .unconfirmed:
                message = "登录请求已提交，教务会话还未确认。请到官方页面查看结果。"
                if reader.loginPageForHandoff() != nil { openSchoolPage(using: reader) }
            case .cancelled:
                break
            }
        }
    }

    private func openSchoolPage(using reader: CampusPortalReader? = nil) {
        portal = CampusPortalDestination(portal: .education, url: CampusPortal.education.loginURL,
                                         title: CampusPortal.education.loginTitle, isSignIn: true,
                                         loginPage: reader?.loginPageForHandoff(), returnService: .academics)
    }

    private func finishWeb() {
        guard let reader = webReader else { return }
        webReader = nil
        verifyWebSession(using: reader, switchingAccount: true)
    }

    private func verifyWebSession(using reader: CampusPortalReader?, switchingAccount: Bool) {
        submitting = true
        request = Task {
            defer { submitting = false }
            await controller.loginFinished(using: reader, switchingAccount: switchingAccount)
            guard !Task.isCancelled else { return }
            if controller.connected {
                password = ""
                dismiss()
            } else {
                message = controller.message ?? "请先在官方页面完成认证。"
            }
        }
    }
}

private struct LoginInputSurface: ViewModifier {
    @Environment(\.theme) private var theme

    func body(content: Content) -> some View {
        content.textFieldStyle(.plain).font(.campus(16)).foregroundStyle(theme.ink)
            .padding(.horizontal, 13).frame(height: 48)
            .background(theme.chip, in: RoundedRectangle(cornerRadius: 12))
    }
}
