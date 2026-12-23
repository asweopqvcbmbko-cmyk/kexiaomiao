import SwiftUI
import WebKit
import CampusDesign

enum CampusPortal: String, Identifiable {
    case study, education, aircon

    var id: String { rawValue }

    var loginURL: URL {
        switch self {
        case .study:
            return URL(string: "https://passport2.chaoxing.com/login?fid=&newversion=true&refer=https%3A%2F%2Fi.chaoxing.com")!
        case .education:
            return URL(string: "https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/homeExt.action")!
        case .aircon:
            return URL(string: "https://hub.17wanxiao.com/bsacs/light.action")!
        }
    }

    var loginTitle: String {
        switch self {
        case .study: return "登录超星学习通"
        case .education: return "登录教务账号"
        case .aircon: return "授权空调电查询"
        }
    }

    @MainActor private static let stores: [CampusPortal: WKWebsiteDataStore] = [
        .study: WKWebsiteDataStore(forIdentifier: UUID(uuidString: "0AC0EF2D-684F-432C-BFF8-542C3E73CA80")!),
        .education: WKWebsiteDataStore(forIdentifier: UUID(uuidString: "A45270B4-A356-401C-AA14-EC65787ED4A0")!),
        .aircon: WKWebsiteDataStore(forIdentifier: UUID(uuidString: "93693668-B09F-4FC5-93BD-AAD3A0C0AC5F")!)
    ]

    @MainActor
    var dataStore: WKWebsiteDataStore { Self.stores[self]! }

    func allows(_ url: URL) -> Bool {
        guard url.scheme == "https", let host = url.host?.lowercased(), url.user == nil, url.password == nil else { return false }
        if self == .aircon {
            if Self.isAirconMeterURL(url) { return true }
            return (url.port == nil || url.port == 443) && ["hub.17wanxiao.com", "open.17wanxiao.com"].contains(host)
        }
        guard url.port == nil || url.port == 443 else { return false }
        if host == "haust.edu.cn" || host.hasSuffix(".haust.edu.cn") { return true }
        return self == .study && (host == "chaoxing.com" || host.hasSuffix(".chaoxing.com"))
    }

    static func isAirconMeterURL(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == "h5cloud.17wanxiao.com" && url.port == 18443 &&
            url.user == nil && url.password == nil && url.path.hasPrefix("/CloudPayment/")
    }

    func isSignIn(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        if host == "passport2.chaoxing.com" || host.hasPrefix("cas.") || host.hasPrefix("cas-haust-") { return true }
        let path = url.path.lowercased()
        return path.contains("/login") || (host == "vpn.haust.edu.cn" && path.hasPrefix("/controller/v1/public/verify")) || (host == "cwpay.haust.edu.cn" && path == "/xysf/caslogin.aspx") || path == "/auth.htm" ||
            (host == "vpn.haust.edu.cn" && ["/", "/portal/shortcut.html"].contains(path))
    }

    @MainActor
    func makeWebView(ephemeral: Bool = false) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = ephemeral ? .nonPersistent() : dataStore
        return WKWebView(frame: .zero, configuration: configuration)
    }

    @MainActor
    func clearSession() async {
        await dataStore.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
    }
}

struct CampusPortalDestination: Identifiable {
    let id = UUID()
    let portal: CampusPortal
    let url: URL
    let title: String
    var isSignIn = false
    var materialCourse: String?
    var loginPage: WKWebView?
    var returnService: CampusSchoolService?
}

enum CampusPasswordLoginResult: Equatable {
    case authenticated, existingSession, verificationRequired, rejected, restricted
    case network, unavailable, unconfirmed, cancelled
}

enum CampusPortalError: LocalizedError, Equatable {
    case signIn, busy, network, unexpected, noReading

    var errorDescription: String? {
        switch self {
        case .signIn: return "登录状态已失效，请在官方网页重新连接。"
        case .busy: return "服务访问受限，请稍后重试。"
        case .network: return "暂时无法连接服务，请检查网络后重试。"
        case .unexpected: return "暂时无法读取官方页面，请在网页中查看。"
        case .noReading: return "电控系统暂未返回该宿舍的读数。"
        }
    }
}

enum CampusSchoolService {
    case academics, campusCard, classrooms, dormElectricity, notices, airconElectricity, fitness

    @MainActor
    var url: URL {
        switch self {
        case .academics: return CampusPortal.education.loginURL
        case .campusCard: return AcademicController.cardWebsite
        case .classrooms: return AcademicController.roomsWebsite
        case .dormElectricity: return AcademicController.electricityWebsite
        case .notices: return URL(string: "https://i-haust-edu-cn-s.haust.edu.cn/main.html#/NewsCenter")!
        case .airconElectricity: return AirconElectricityService.project
        case .fitness: return URL(string: "https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/Index")!
        }
    }

    @MainActor
    func contains(_ page: URL) -> Bool {
        guard CampusPortal.education.allows(page), page.host == url.host,
              !CampusPortal.education.isSignIn(page) else { return false }
        switch self {
        case .academics: return page.path.hasPrefix("/eams/")
        case .classrooms: return page.path == "/h5" || page.path.hasPrefix("/h5/")
        case .dormElectricity: return page.path.lowercased().hasPrefix("/xysf/")
        case .campusCard, .notices: return page.path == url.path
        case .airconElectricity: return false
        case .fitness: return page.path == "/" || page.path.lowercased().hasPrefix("/home/")
        }
    }

}

@MainActor
final class CampusPortalReader: NSObject, WKNavigationDelegate {
    private let portal: CampusPortal
    private let webView: WKWebView
    private var pending: CheckedContinuation<URL, Error>?
    private var navigation: WKNavigation?
    private var navigationID: UUID?
    private var loginNavigationError: CampusPortalError?
    private var waitingForAirconReturn = false
    private var waitingForPaymentReturn = false
    private var waitingForClassroomReturn = false
    private var webVPNTargetHost: String?
    private var timeout: Task<Void, Never>?
    private var scriptPending: CheckedContinuation<String, Error>?
    private var scriptTimeout: Task<Void, Never>?
    private var scriptID: UUID?

    init(portal: CampusPortal, returningPage: WKWebView? = nil, ephemeral: Bool = false) {
        self.portal = portal
        webView = returningPage ?? portal.makeWebView(ephemeral: ephemeral)
        webView.frame.size = CGSize(width: 390, height: 800)
        super.init()
        webView.navigationDelegate = self
        if returningPage != nil { webView.uiDelegate = nil }
    }

    func isAtService(_ service: CampusSchoolService, exactPath: Bool = false) -> Bool {
        guard let page = webView.url, service.contains(page) else { return false }
        return !exactPath || page.path == service.url.path
    }

    func load(_ url: URL) async throws {
        try await load(url, authorizationReturn: false)
    }

    func renew(with credential: CampusSavedLogin.Credential, whileAllowed: () -> Bool = { true }) async -> Bool {
        defer { webView.stopLoading() }
        let result = await authenticate(with: credential, whileAllowed: whileAllowed)
        return result == .authenticated || result == .existingSession
    }

    func loginPageForHandoff() -> WKWebView? {
        guard let url = webView.url, portal.allows(url),
              portal.isSignIn(url) || (portal == .education &&
                (url.host == portal.loginURL.host || url.host == "vpn.haust.edu.cn")) else { return nil }
        return webView
    }

    func authenticate(with credential: CampusSavedLogin.Credential, whileAllowed: () -> Bool = { true }) async -> CampusPasswordLoginResult {
        guard portal != .aircon else { return .unavailable }
        guard whileAllowed() else { return .cancelled }
        loginNavigationError = nil
        do {
            do { try await load(portal.loginURL, authorizationReturn: false, timeoutSeconds: portal == .education ? 38 : 17) }
            catch let issue as CampusPortalError where issue == .signIn || issue == .unexpected {}

            var submittedPages: Set<String> = []
            var sawPasswordPage = false
            var clickedLanding: Set<URL> = []
            var returnedToEducation = false
            let clock = ContinuousClock()
            var deadline = clock.now + .seconds(portal == .education ? 30 : 18)
            while clock.now < deadline {
                try Task.checkCancellation()
                guard whileAllowed() else { return .cancelled }
                if let error = loginNavigationError { return Self.loginResult(for: error) }
                if let url = webView.url, portal.allows(url) {
                    if await signedInAfterRenewal(url) { return submittedPages.isEmpty ? .existingSession : .authenticated }
                    if !submittedPages.isEmpty, url.host == portal.loginURL.host { returnedToEducation = true }
                    if isPasswordPage(url) {
                        guard whileAllowed() else { return .cancelled }
                        sawPasswordPage = true
                        let service = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                            .queryItems?.first { $0.name == "service" }?.value
                        let page = [url.host ?? "", url.path, service ?? ""].joined(separator: "|")
                        let canSubmit = submittedPages.isEmpty ||
                            (portal == .education && returnedToEducation && submittedPages.count == 1 && !submittedPages.contains(page))
                        let result = try? await webView.callAsyncJavaScript(Self.submitPassword, arguments: [
                            "school": portal == .education, "username": canSubmit ? credential.username : "",
                            "password": canSubmit ? credential.password : "", "inspectOnly": !canSubmit
                        ], in: nil, contentWorld: .defaultClient) as? String
                        switch result {
                        case "needs-user": return .verificationRequired
                        case "rejected": return .rejected
                        case "restricted": return .restricted
                        case "submitted":
                            submittedPages.insert(page)
                            returnedToEducation = false
                            deadline = max(deadline, clock.now + .seconds(30))
                        default: break
                        }
                    } else if portal == .education, let host = url.host,
                              ["jwgl-haust-edu-cn-s.haust.edu.cn", "vpn.haust.edu.cn"].contains(host),
                              !clickedLanding.contains(url),
                              (try? await webView.evaluateJavaScript(Self.clickSchoolLogin, in: nil, contentWorld: .defaultClient)) as? Bool == true {
                        clickedLanding.insert(url)
                    }
                }
                try await Task.sleep(for: .milliseconds(500))
            }
            if !submittedPages.isEmpty { return .unconfirmed }
            return sawPasswordPage ? .unavailable : .network
        } catch is CancellationError { return .cancelled }
        catch { return Self.loginResult(for: error) }
    }

    private static func loginResult(for error: Error) -> CampusPasswordLoginResult {
        switch error as? CampusPortalError {
        case .busy: return .restricted
        case .unexpected: return .unavailable
        default: return .network
        }
    }

    private func isPasswordPage(_ url: URL) -> Bool {
        if portal == .study { return url.host == "passport2.chaoxing.com" && url.path == "/login" }
        return ["cas.haust.edu.cn", "cas-haust-edu-cn-s.haust.edu.cn"].contains(url.host ?? "") &&
            url.path.range(of: #"^/(?:cas|authserver)/login(?:;[^/]*)?/?$"#, options: .regularExpression) != nil
    }

    private struct RenewalCheck: Decodable { let login: Bool; let recognized: Bool }

    private func signedInAfterRenewal(_ url: URL) async -> Bool {
        if portal == .study { return url.host == "i.chaoxing.com" && !portal.isSignIn(url) }
        guard url.host == portal.loginURL.host, url.path.hasPrefix("/eams/"), !portal.isSignIn(url),
              let status = try? await decode(RenewalCheck.self, from: AcademicController.accountScript) else { return false }
        return status.recognized && !status.login
    }

    private static let clickSchoolLogin = #"""
    (() => {
        if (location.protocol !== 'https:' || (location.port && location.port !== '443') ||
            !['jwgl-haust-edu-cn-s.haust.edu.cn', 'vpn.haust.edu.cn'].includes(location.hostname)) return false;
        const schoolLogin = [...document.querySelectorAll('button,a,input[type=submit],input[type=button],[role=button],.el-button,span')]
            .find(el => !el.disabled && el.getClientRects().length &&
                /^(?:统一身份认证登录|统一身份认证|登录|立即登录|统一认证登录)$/.test((el.innerText || el.value || '').replace(/\s+/g, '')));
        if (!schoolLogin) return false;
        if (schoolLogin.matches('a[target="_blank"]')) schoolLogin.target = '_self';
        schoolLogin.click();
        return true;
    })()
    """#

    private static let submitPassword = #"""
    if (location.protocol !== 'https:' || (location.port && location.port !== '443') || !(school
        ? /^cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn$/.test(location.hostname) &&
          /^\/(?:cas|authserver)\/login(?:;[^/]*)?\/?$/.test(location.pathname)
        : location.hostname === 'passport2.chaoxing.com' && location.pathname === '/login')) return 'needs-user';
    const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const notice = [...document.querySelectorAll('[role=alert],.el-message--error,.el-form-item__error,.login-error,.error-msg,#loginError1,#msg')]
        .filter(visible).map(el => (el.innerText || '').trim()).join(' ');
    if (/锁定|尝试次数过多|访问过于频繁|冻结|触发限制/.test(notice)) return 'restricted';
    if (/密码.{0,8}(?:错误|不正确)|(?:账号|用户名|密码).{0,12}(?:有误|不匹配)|用户不存在|无效凭证/.test(notice)) return 'rejected';
    const inputs = [...document.querySelectorAll('input')].filter(visible);
    const hints = el => [el.id, el.name, el.placeholder, el.autocomplete, el.getAttribute('aria-label')].join(' ');
    if (inputs.some(el => /captcha|yzm|verify.?code|验证码|短信码/i.test(hints(el))) ||
        [...document.querySelectorAll('iframe,.geetest_panel,.slider-captcha,.el-dialog')].some(el => visible(el) &&
            /captcha|verify|geetest|二次认证|安全验证|修改密码|动态码|滑动/.test([el.src, el.className, el.innerText].join(' ')))) return 'needs-user';
    if (inspectOnly) return 'waiting';
    const accountInputs = inputs.filter(el => /^(text|tel|email|number)$/.test(el.type) && !el.disabled && !el.readOnly);
    const account = school ? accountInputs.find(el => /user|account|student|学号|工号|账号|用户名/i.test(hints(el))) ??
        (accountInputs.length === 1 ? accountInputs[0] : null) : document.querySelector('#phone');
    const pass = school ? inputs.find(el => el.type === 'password' && !el.disabled) : document.querySelector('#pwd');
    const submit = school ? [...document.querySelectorAll('button,input[type=submit],input[type=button],[role=button],a')]
        .find(el => visible(el) && !el.disabled &&
            /^(?:登录|立即登录|确认登录|统一身份认证登录)$/.test((el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\s+/g, ''))) :
        document.querySelector('#loginBtn');
    if (![account, pass, submit].every(visible) || pass.type !== 'password' || pass.readOnly || submit.disabled) return 'waiting';
    const form = submit.form || pass.form;
    if (form) {
        const action = new URL(submit.getAttribute('formaction') || form.action, location.href);
        if (action.origin !== location.origin) return 'needs-user';
    }
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const [el, value] of [[account, username], [pass, password]]) {
        set.call(el, value);
        for (const event of ['input', 'change', 'keyup']) el.dispatchEvent(new Event(event, {bubbles: true}));
    }
    return await new Promise(resolve => setTimeout(() => {
        if (!submit.isConnected || submit.disabled) { resolve('waiting'); return; }
        resolve('submitted');
        setTimeout(() => { if (submit.isConnected && !submit.disabled) submit.click(); }, 0);
    }, 50));
    """#

    func authorizeAircon(idToken: String) async throws {
        guard portal == .aircon else { throw CampusPortalError.unexpected }
        let start = portal.loginURL.appending(queryItems: [
            .init(name: "flag", value: "supwisdomapp_hnkjdxjf"), .init(name: "ecardFunc", value: "index"),
            .init(name: "token", value: idToken)
        ])
        try await load(start, authorizationReturn: true)
    }

    func authorizeDormElectricity() async throws {
        guard portal == .education else { throw CampusPortalError.unexpected }
        try await load(DormElectricityService.authorizationURL, authorizationReturn: false,
                       paymentReturn: true, timeoutSeconds: 20)
    }

    func openClassrooms(_ url: URL) async throws {
        guard portal == .education else { throw CampusPortalError.unexpected }
        loginNavigationError = nil
        try await load(url, authorizationReturn: false, classroomReturn: true, timeoutSeconds: 20)
    }

    func waitForClassroomToken(script: String, rejecting rejected: String?) async throws -> String {
        guard portal == .education else { throw CampusPortalError.unexpected }
        let clock = ContinuousClock()
        let deadline = clock.now + .seconds(12)
        while clock.now < deadline {
            try Task.checkCancellation()
            if let issue = loginNavigationError { throw issue }
            if let page = webView.url, isPasswordPage(page), !webView.isLoading {
                throw CampusPortalError.signIn
            }
            if isAtService(.classrooms),
               let tokens = (try? await webView.evaluateJavaScript(script, in: nil, contentWorld: .defaultClient)) as? [String],
               let token = tokens.first(where: { $0 != rejected }) {
                try Task.checkCancellation()
                return token
            }
            try await Task.sleep(for: .milliseconds(250))
        }
        throw CampusPortalError.signIn
    }

    private func load(_ url: URL, authorizationReturn: Bool, paymentReturn: Bool = false,
                      classroomReturn: Bool = false,
                      timeoutSeconds: Int = 17) async throws {
        guard portal.allows(url), pending == nil else { throw CampusPortalError.unexpected }
        let id = UUID()
        let landed: URL = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                if Task.isCancelled {
                    continuation.resume(throwing: CancellationError())
                    return
                }
                pending = continuation
                navigationID = id
                waitingForAirconReturn = authorizationReturn
                waitingForPaymentReturn = paymentReturn
                waitingForClassroomReturn = classroomReturn
                if portal == .education, let host = url.host, host.hasSuffix("-haust-edu-cn-s.haust.edu.cn") {
                    webVPNTargetHost = host
                }
                navigation = webView.load(URLRequest(url: url, timeoutInterval: Double(timeoutSeconds - 2)))
                timeout = Task { [weak self] in
                    do { try await Task.sleep(for: .seconds(timeoutSeconds)) } catch { return }
                    if self?.navigationID == id { self?.interrupt(with: CampusPortalError.network) }
                }
            }
        } onCancel: {
            Task { @MainActor [weak self] in
                if self?.navigationID == id { self?.interrupt(with: CancellationError()) }
            }
        }
        guard !portal.isSignIn(landed) else { throw CampusPortalError.signIn }
        let reachedExpectedSite = authorizationReturn ? CampusPortal.isAirconMeterURL(landed) :
            paymentReturn ? Self.isPaymentHome(landed) :
            classroomReturn ? CampusSchoolService.classrooms.contains(landed) : landed.host == url.host
        guard reachedExpectedSite else {
            throw CampusPortalError.unexpected
        }
    }

    func decode<Value: Decodable>(_ type: Value.Type, from script: String) async throws -> Value {
        try await Self.decode(type, from: script, in: webView, portal: portal)
    }

    static func decode<Value: Decodable>(_ type: Value.Type, from script: String, in webView: WKWebView,
                                         portal: CampusPortal) async throws -> Value {
        try Task.checkCancellation()
        if let page = webView.url, portal.isSignIn(page) { throw CampusPortalError.signIn }
        guard let site = webView.url, portal.allows(site),
              let result = try await webView.evaluateJavaScript(script, in: nil, contentWorld: .defaultClient) as? String,
              let data = result.data(using: .utf8) else { throw CampusPortalError.unexpected }
        try Task.checkCancellation()
        return try JSONDecoder().decode(type, from: data)
    }

    func readNoticeArticle<Value: Decodable>(_ type: Value.Type, url: URL, title: String,
                                              script: String) async throws -> Value {
        guard portal == .education, let site = webView.url, portal.allows(site),
              site.host == url.host, site.path == url.path else { throw CampusPortalError.unexpected }
        return try await readService(type, script: script, arguments: ["title": title], timeoutSeconds: 8)
    }

    func cancel() {
        interrupt(with: CancellationError())
        if let scriptID { finishScript(scriptID, .failure(CancellationError())) }
    }

    func readSchoolService<Value: Decodable>(_ type: Value.Type, service: CampusSchoolService,
                                             script: String, arguments: [String: Any]) async throws -> Value {
        try Task.checkCancellation()
        guard let site = webView.url, scriptPending == nil else { throw CampusPortalError.unexpected }
        if service == .airconElectricity {
            guard portal == .aircon, CampusPortal.isAirconMeterURL(site) else { throw CampusPortalError.unexpected }
        } else {
            if portal.isSignIn(site) { throw CampusPortalError.signIn }
            guard portal == .education, service.contains(site),
                  service != .dormElectricity || site.path == service.url.path else { throw CampusPortalError.unexpected }
        }
        do {
            return try await readService(type, script: script, arguments: arguments,
                                         timeoutSeconds: service == .classrooms ? 32 : 16)
        } catch {
            try Task.checkCancellation()
            if let page = webView.url, portal.isSignIn(page) { throw CampusPortalError.signIn }
            throw error
        }
    }

    func readStudyProgress<Value: Decodable>(_ type: Value.Type, script: String,
                                            arguments: [String: Any]) async throws -> Value {
        guard portal == .study, let site = webView.url, portal.allows(site), site.host == "stat2-ans.chaoxing.com",
              site.path == "/study-data/index" else { throw CampusPortalError.unexpected }
        return try await readService(type, script: script, arguments: arguments)
    }

    private func readService<Value: Decodable>(_ type: Value.Type, script: String,
                                               arguments: [String: Any], timeoutSeconds: Int = 16) async throws -> Value {
        try Task.checkCancellation()
        guard scriptPending == nil else { throw CampusPortalError.unexpected }
        let id = UUID()
        let response: String = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
                if Task.isCancelled {
                    continuation.resume(throwing: CancellationError())
                    return
                }
                scriptID = id
                scriptPending = continuation
                scriptTimeout = Task { [weak self] in
                    do { try await Task.sleep(for: .seconds(timeoutSeconds)) } catch { return }
                    self?.finishScript(id, .failure(CampusPortalError.network))
                }
                webView.callAsyncJavaScript(script, arguments: arguments, in: nil, in: .defaultClient) { [weak self] result in
                    self?.finishScript(id, result.flatMap {
                        ($0 as? String).map(Result.success) ?? .failure(CampusPortalError.unexpected)
                    })
                }
            }
        } onCancel: {
            Task { @MainActor [weak self] in self?.finishScript(id, .failure(CancellationError())) }
        }
        try Task.checkCancellation()
        let data = Data(response.utf8)
        let envelope = try JSONDecoder().decode(Response<Value>.self, from: data)
        if envelope.login { throw CampusPortalError.signIn }
        if envelope.busy { throw CampusPortalError.busy }
        if envelope.unavailable { throw CampusPortalError.network }
        if envelope.noReading == true { throw CampusPortalError.noReading }
        guard let value = envelope.data else { throw CampusPortalError.unexpected }
        return value
    }

    private func finishScript(_ id: UUID, _ result: Result<String, Error>) {
        guard id == scriptID else { return }
        scriptTimeout?.cancel()
        scriptTimeout = nil
        scriptID = nil
        let continuation = scriptPending
        scriptPending = nil
        continuation?.resume(with: result)
    }

    private struct Response<Value: Decodable>: Decodable {
        let data: Value?
        let login: Bool
        let busy: Bool
        let unavailable: Bool
        let noReading: Bool?
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, portal.allows(url) else {
            if action.targetFrame?.isMainFrame != false { finish(.failure(CampusPortalError.unexpected)) }
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        guard response.isForMainFrame, let response = response.response as? HTTPURLResponse else { return .allow }
        switch response.statusCode {
        case 401:
            finish(.failure(CampusPortalError.signIn))
        case 403 where portal == .aircon:
            finish(.failure(CampusPortalError.signIn))
        case 403, 429:
            loginNavigationError = .busy
            finish(.failure(CampusPortalError.busy))
        case 500...599 where portal == .aircon && !waitingForAirconReturn:
            return .allow
        case 400...599:
            loginNavigationError = .network
            finish(.failure(CampusPortalError.network))
        default:
            return .allow
        }
        return .cancel
    }

    private static func isPaymentHome(_ url: URL) -> Bool {
        url.host == "cwpay.haust.edu.cn" && url.path.lowercased().hasPrefix("/xysf/") &&
            !CampusPortal.education.isSignIn(url)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if waitingForAirconReturn {
            if let url = webView.url, CampusPortal.isAirconMeterURL(url) { finish(.success(url)) }
            return
        }
        if waitingForPaymentReturn, let url = webView.url {
            if Self.isPaymentHome(url) || isPasswordPage(url) || url.path.lowercased().hasSuffix("/login.aspx") {
                finish(.success(url))
            }
            return
        }
        if waitingForClassroomReturn, let url = webView.url {
            if CampusSchoolService.classrooms.contains(url) || isPasswordPage(url) {
                finish(.success(url))
            }
            return
        }
        if let target = webVPNTargetHost, let url = webView.url {
            if url.host == "vpn.haust.edu.cn", url.path.hasPrefix("/controller/v1/public/verify") { return }
            if url.host == target || portal.isSignIn(url) {
                finish(.success(url))
                return
            }
        }
        guard self.navigation == navigation, let url = webView.url else { return }
        finish(.success(url))
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { loginNavigationError = .network }
        if waitingForClassroomReturn && (error as NSError).code == NSURLErrorCancelled { return }
        if self.navigation == navigation || ((waitingForAirconReturn || waitingForPaymentReturn || waitingForClassroomReturn) && (error as NSError).code != NSURLErrorCancelled) {
            finish(.failure(CampusPortalError.network))
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { loginNavigationError = .network }
        if waitingForClassroomReturn && (error as NSError).code == NSURLErrorCancelled { return }
        if self.navigation == navigation || ((waitingForAirconReturn || waitingForPaymentReturn || waitingForClassroomReturn) && (error as NSError).code != NSURLErrorCancelled) {
            finish(.failure(CampusPortalError.network))
        }
    }

    private func interrupt(with error: Error) {
        finish(.failure(error))
        webView.stopLoading()
    }

    private func finish(_ result: Result<URL, Error>) {
        timeout?.cancel()
        timeout = nil
        navigation = nil
        navigationID = nil
        waitingForAirconReturn = false
        waitingForPaymentReturn = false
        waitingForClassroomReturn = false
        webVPNTargetHost = nil
        let continuation = pending
        pending = nil
        continuation?.resume(with: result)
    }
}

struct CampusPortalSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var theme
    let destination: CampusPortalDestination
    var onDone: (() -> Void)?
    var onDownload: ((URL, String) -> Void)?
    var onServiceReturn: ((CampusPortalReader) -> Void)?
    var onFinishedPage: ((WKWebView) async -> Void)?
    @StateObject private var browser = PortalBrowserState()

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if let host = browser.host ?? destination.url.host {
                    Label(host, systemImage: "lock")
                        .font(.campus(11, .medium)).foregroundStyle(theme.grey)
                        .frame(maxWidth: .infinity).padding(.vertical, 7)
                        .background(theme.ground)
                        .accessibilityIdentifier("portal-host")
                }
                if let error = browser.error {
                    VStack(spacing: 12) {
                        EmptyCard(title: "网页载入失败", sub: error, icon: .shield)
                        Button("重试") { browser.retry() }.tint(theme.iris)
                    }
                    .padding(16)
                }
                if let notice = browser.downloadNotice {
                    Text(notice).font(.campus(12, .medium)).foregroundStyle(theme.slate)
                        .frame(maxWidth: .infinity).padding(8)
                }
                PortalWebView(destination: destination, state: browser, onDownload: onDownload)
                    .overlay(alignment: .top) {
                        if browser.loading { ProgressView().padding(.top, 12).allowsHitTesting(false) }
                    }
                    .task(id: browser.finishedURL) {
                        guard browser.finishedURL != nil, let page = browser.webView, let onFinishedPage else { return }
                        await onFinishedPage(page)
                    }
            }
            .navigationTitle(destination.title)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(destination.returnService == nil ? "关闭" : "取消") { dismiss() }
                }
                ToolbarItem(placement: .primaryAction) {
                    if let service = destination.returnService {
                        Button("同步并返回") {
                            guard let page = browser.webView, let url = page.url, service.contains(url) else { return }
                            onServiceReturn?(CampusPortalReader(portal: destination.portal, returningPage: page))
                            dismiss()
                        }
                        .tint(theme.iris)
                        .disabled(browser.loading || browser.finishedURL.map(service.contains) != true)
                    } else if destination.isSignIn {
                        Button("完成") {
                            dismiss()
                            onDone?()
                        }
                        .tint(theme.iris)
                    }
                }
            }
        }
    }
}

@MainActor
private final class PortalBrowserState: ObservableObject {
    @Published var loading = true
    @Published var error: String?
    @Published var host: String?
    @Published var finishedURL: URL?
    @Published var downloadNotice: String?
    weak var webView: WKWebView?
    var initialURL: URL?

    func retry() {
        error = nil
        if webView?.url != nil { webView?.reload() }
        else if let initialURL { webView?.load(URLRequest(url: initialURL, timeoutInterval: 20)) }
    }
}

private struct PortalWebView {
    let destination: CampusPortalDestination
    @ObservedObject var state: PortalBrowserState
    let onDownload: ((URL, String) -> Void)?

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
        let destination: CampusPortalDestination
        let state: PortalBrowserState
        let onDownload: ((URL, String) -> Void)?
        private var downloads: [WKDownload: URL] = [:]

        init(destination: CampusPortalDestination, state: PortalBrowserState, onDownload: ((URL, String) -> Void)?) {
            self.destination = destination
            self.state = state
            self.onDownload = onDownload
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url, destination.portal.allows(url) else {
                if action.targetFrame?.isMainFrame != false {
                    state.error = "此地址不属于对应的官方登录服务。"
                    state.loading = false
                }
                return .cancel
            }
            if destination.materialCourse != nil, action.shouldPerformDownload { return .download }
            return .allow
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationResponse) async -> WKNavigationResponsePolicy {
            guard destination.materialCourse != nil,
                  let response = action.response as? HTTPURLResponse,
                  (200..<300).contains(response.statusCode), let url = response.url,
                  destination.portal.allows(url) else { return .allow }
            let disposition = response.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
            return disposition.hasPrefix("attachment") || !action.canShowMIMEType ? .download : .allow
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                      suggestedFilename: String) async -> URL? {
            state.loading = false
            guard destination.materialCourse != nil, let url = response.url, destination.portal.allows(url),
                  let filename = StudyDownload.safeFilename(suggestedFilename),
                  (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) == true else {
                state.downloadNotice = "此文件暂无法下载。可在学习通 App 中打开。"
                return nil
            }
            let directory = StudyDownload.root.appendingPathComponent(UUID().uuidString, isDirectory: true)
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let file = directory.appendingPathComponent(filename)
                downloads[download] = file
                state.downloadNotice = "正在下载 \(filename)…"
                return file
            } catch {
                state.downloadNotice = "暂时无法保存文件，请检查本机存储。"
                return nil
            }
        }

        func download(_ download: WKDownload, decidedPolicyForHTTPRedirection response: HTTPURLResponse,
                      newRequest request: URLRequest) async -> WKDownload.RedirectPolicy {
            request.url.map(destination.portal.allows) == true ? .allow : .cancel
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let file = downloads.removeValue(forKey: download), let course = destination.materialCourse else { return }
            onDownload?(file, course)
            state.downloadNotice = "已保存 \(file.lastPathComponent)"
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            if let file = downloads.removeValue(forKey: download) {
                try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
            }
            state.downloadNotice = "下载未完成，请在资料页重试。"
        }

        func cancelDownloads() {
            for (download, file) in downloads {
                download.cancel { _ in try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
            }
            downloads.removeAll()
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if action.targetFrame == nil, let url = action.request.url, destination.portal.allows(url) {
                webView.load(action.request)
            }
            return nil
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            state.loading = true
            state.error = nil
            state.finishedURL = nil
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
            state.host = webView.url?.host
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            state.finishedURL = webView.url
            state.loading = false
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            showError(error)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            showError(error)
        }

        private func showError(_ error: Error) {
            guard (error as NSError).code != NSURLErrorCancelled else { return }
            state.loading = false
            state.error = "暂时无法连接官方网页，请检查网络后重试。"
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator(destination: destination, state: state, onDownload: onDownload) }

    func makeWebView(coordinator: Coordinator) -> WKWebView {
        let loginPage = destination.loginPage.flatMap { page in
            page.url.map(destination.portal.allows) == true ? page : nil
        }
        let webView = loginPage ?? destination.portal.makeWebView()
        webView.navigationDelegate = coordinator
        webView.uiDelegate = coordinator
        webView.allowsBackForwardNavigationGestures = true
        state.webView = webView
        if destination.portal.allows(destination.url) {
            state.initialURL = destination.url
            if loginPage == nil {
                webView.load(URLRequest(url: destination.url, timeoutInterval: destination.isSignIn ? 35 : 20))
            } else {
                Task { @MainActor in
                    state.host = webView.url?.host
                    state.loading = webView.isLoading
                    state.finishedURL = webView.isLoading ? nil : webView.url
                }
            }
        }
        return webView
    }
}

#if os(iOS)
extension PortalWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { makeWebView(coordinator: context.coordinator) }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) { coordinator.cancelDownloads() }
}
#elseif os(macOS)
extension PortalWebView: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { makeWebView(coordinator: context.coordinator) }
    func updateNSView(_ view: WKWebView, context: Context) {}
    static func dismantleNSView(_ view: WKWebView, coordinator: Coordinator) { coordinator.cancelDownloads() }
}
#endif
