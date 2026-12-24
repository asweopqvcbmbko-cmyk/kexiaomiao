// Only HTTPS Chat Completions endpoints. Bind each encrypted credential to this exact URL.
export function endpoint(raw) {
  if (typeof raw !== 'string' || !/^https:\/\/[a-z\d.-]+(?::\d+)?(?:\/[\w./~-]*)?$/i.test(raw)) {
    throw new Error('请填写 HTTPS 接口地址，不含参数、账号或密钥')
  }
  const url = new URL(raw)
  const host = url.hostname.replace(/\.+$/, '')
  if (host !== url.hostname || !/\.[a-z]{2,}$/i.test(host) ||
      /(^|\.)(?:edu(?:\.cn)?|chaoxing\.com|17wanxiao\.com|luoyangcampus\.cn|qianze\.top|xueyinonline\.com|cxstar\.com|local|localhost)$/i.test(host) ||
      /(?:^|[.-])(?:haust|cas|sso|authserver|webvpn|passport2|vpn|jwgl)(?:[.-]|$)/i.test(host)) {
    throw new Error('禁止向校园、认证或本地地址发送 AI 密钥')
  }
  url.pathname = url.pathname.replace(/\/+$/, '')
  if (!url.pathname.endsWith('/chat/completions')) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/chat/completions'
  }
  return url.href
}
