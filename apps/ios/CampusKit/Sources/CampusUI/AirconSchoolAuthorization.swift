import Foundation
import Security

enum AirconAuthorizationError: LocalizedError, Equatable {
    case rejected, verificationRequired, busy, unavailable

    var errorDescription: String? {
        switch self {
        case .rejected: return "学校统一身份认证未通过。请核对账号和密码后再试。"
        case .verificationRequired: return "学校要求额外验证。请打开「我i科大」完成验证后再试。"
        case .busy: return "学校统一身份认证暂时限制请求，请稍后再试。"
        case .unavailable: return "暂时无法连接学校统一身份认证，请检查网络后重试。"
        }
    }
}

enum AirconSchoolAuthorization {
    private static let publicKeyURL = URL(string: "https://cas.haust.edu.cn/cas/jwt/publicKey")!
    private static let passwordURL = URL(string: "https://cas.haust.edu.cn/token/password/passwordLogin")!

    static func authorize(username: String, password: String, installationID: String) async throws -> String {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 16
        let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }

        let (keyData, keyResponse) = try await session.data(from: publicKeyURL)
        guard let response = keyResponse as? HTTPURLResponse, response.url == publicKeyURL else {
            throw AirconAuthorizationError.unavailable
        }
        if response.statusCode == 429 { throw AirconAuthorizationError.busy }
        guard response.statusCode == 200, let pem = String(data: keyData, encoding: .utf8) else {
            throw AirconAuthorizationError.unavailable
        }
        let encrypted = try encrypt(password: password, publicKeyPEM: pem)
        try Task.checkCancellation()

        var request = URLRequest(url: passwordURL)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded; charset=UTF-8", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = form([
            ("username", username), ("password", encrypted),
            ("appId", "com.lantu.MobileCampus.haust.pub"), ("osType", "ios"),
            ("deviceId", installationID), ("clientId", ""), ("geo", "")
        ])
        let (data, loginResponse) = try await session.data(for: request)
        guard let http = loginResponse as? HTTPURLResponse, http.url == passwordURL else {
            throw AirconAuthorizationError.unavailable
        }
        return try token(from: data, status: http.statusCode)
    }

    static func token(from data: Data, status: Int) throws -> String {
        if status == 429 { throw AirconAuthorizationError.busy }
        if status == 403 || (300..<400).contains(status) { throw AirconAuthorizationError.verificationRequired }
        if status >= 500 { throw AirconAuthorizationError.unavailable }
        guard data.count <= 65_536, let response = try? JSONDecoder().decode(TokenReply.self, from: data) else {
            throw AirconAuthorizationError.rejected
        }
        let message = response.message ?? response.msg ?? ""
        if message.range(of: #"锁定|锁住|尝试次数|频繁|too many"#, options: [.regularExpression, .caseInsensitive]) != nil {
            throw AirconAuthorizationError.busy
        }
        if message.range(of: #"验证码|二次验证|多因素|captcha|verification"#, options: [.regularExpression, .caseInsensitive]) != nil {
            throw AirconAuthorizationError.verificationRequired
        }
        guard status == 200, let token = response.data?.idToken ?? response.idToken,
              token.count <= 12_288,
              token.range(of: #"^[A-Za-z0-9_.~-]+$"#, options: .regularExpression) != nil else {
            throw AirconAuthorizationError.rejected
        }
        return token
    }

    static func encrypt(password: String, publicKeyPEM: String) throws -> String {
        let base64 = publicKeyPEM.replacingOccurrences(of: "-----BEGIN PUBLIC KEY-----", with: "")
            .replacingOccurrences(of: "-----END PUBLIC KEY-----", with: "")
            .filter { !$0.isWhitespace }
        guard base64.count <= 8192, let spki = Data(base64Encoded: base64),
              let keyBytes = rsaPublicKey(from: spki),
              let key = SecKeyCreateWithData(keyBytes as CFData, [
                kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeyClass: kSecAttrKeyClassPublic
              ] as CFDictionary, nil),
              SecKeyIsAlgorithmSupported(key, .encrypt, .rsaEncryptionPKCS1),
              password.utf8.count <= SecKeyGetBlockSize(key) - 11,
              let cipher = SecKeyCreateEncryptedData(key, .rsaEncryptionPKCS1, Data(password.utf8) as CFData, nil) else {
            throw AirconAuthorizationError.unavailable
        }
        return "__RSA__" + (cipher as Data).base64EncodedString()
    }

    private static func rsaPublicKey(from spki: Data) -> Data? {
        func take(_ tag: UInt8, from bytes: inout Data.SubSequence) -> Data.SubSequence? {
            guard bytes.popFirst() == tag, let next = bytes.popFirst() else { return nil }
            var count = Int(next)
            if next >= 128 {
                let length = Int(next & 127)
                guard (1...3).contains(length), bytes.count >= length else { return nil }
                count = 0
                for _ in 0..<length {
                    guard let byte = bytes.popFirst() else { return nil }
                    count = count * 256 + Int(byte)
                }
            }
            guard bytes.count >= count else { return nil }
            let value = bytes.prefix(count)
            bytes = bytes.dropFirst(count)
            return value
        }

        let rsaOID = Data([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01])
        var bytes = spki[...]
        guard var sequence = take(0x30, from: &bytes), bytes.isEmpty,
              var algorithm = take(0x30, from: &sequence),
              let oid = take(0x06, from: &algorithm), oid == rsaOID,
              var key = take(0x03, from: &sequence), sequence.isEmpty, key.popFirst() == 0 else { return nil }
        return Data(key)
    }

    private static func form(_ entries: [(String, String)]) -> Data {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        let body = entries.map { key, value in
            key + "=" + (value.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")
        }.joined(separator: "&")
        return Data(body.utf8)
    }

    private struct TokenReply: Decodable {
        struct Payload: Decodable { let idToken: String? }
        let data: Payload?
        let idToken: String?
        let message: String?
        let msg: String?

        enum CodingKeys: String, CodingKey { case data, idToken, message, msg }

        init(from decoder: Decoder) throws {
            let values = try decoder.container(keyedBy: CodingKeys.self)
            data = try? values.decode(Payload.self, forKey: .data)
            idToken = try? values.decode(String.self, forKey: .idToken)
            message = try? values.decode(String.self, forKey: .message)
            msg = try? values.decode(String.self, forKey: .msg)
        }
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }
}
