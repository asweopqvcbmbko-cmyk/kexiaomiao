const https = require('node:https')

/**
 * 极简 POST 客户端（只用 node 内置 https，不引第三方库）。
 *
 * 为什么默认 insecure：app.zzsx.cn 的证书主机名对不上，Python 参考实现
 * 也是 `CERT_NONE`（check_ports.py 的 _SSL_CTX）。这里保持一致，否则
 * 换个网络环境就可能直接连不上。
 */
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) ' +
  'AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ' +
  'MicroMessenger/8.0.49 NetType/WIFI Language/zh_CN miniProgram'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function postJson(url, body, opt = {}) {
  const timeoutMs = opt.timeoutMs || 12000
  const retries = Math.max(1, opt.retries || 2)
  const headers = Object.assign(
    {
      'User-Agent': UA,
      'Content-Type': 'application/json;charset=UTF-8',
      Accept: 'application/json, text/plain, */*'
    },
    opt.headers || {}
  )
  const payload = Buffer.from(JSON.stringify(body), 'utf8')

  return new Promise((resolve, reject) => {
    let attempt = 0

    const once = () => {
      attempt += 1
      let settled = false
      let timer
      const finish = (error, value, retryable = true) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (error) fail(error, retryable)
        else resolve(value)
      }
      const u = new URL(url)
      const req = https.request(
        {
          method: 'POST',
          hostname: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          headers: Object.assign({ 'Content-Length': payload.length }, headers),
          // 默认严格校验 TLS 证书，仅在显式传 opt.insecure === true 时放行
          rejectUnauthorized: opt.insecure !== true,
          timeout: timeoutMs
        },
        (res) => {
          const chunks = []
          res.on('data', (c) => chunks.push(c))
          res.on('error', finish)
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8')
            if (res.statusCode < 200 || res.statusCode >= 300) {
              return finish(new Error(`HTTP ${res.statusCode} ${text.slice(0, 160)}`), undefined, res.statusCode >= 500 || res.statusCode === 408)
            }
            try {
              finish(null, JSON.parse(text))
            } catch (err) {
              finish(new Error(`响应不是 JSON：${text.slice(0, 160)}`))
            }
          })
        }
      )
      req.on('timeout', () => req.destroy(new Error('timeout')))
      req.on('error', finish)
      timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs)
      req.write(payload)
      req.end()
    }

    const fail = (err, retryable) => {
      if (retryable && attempt < retries) {
        // 指数退避：1.2s / 2.4s …
        sleep(1200 * attempt).then(once)
        return
      }
      reject(new Error(`接口请求失败：${err.name}: ${err.message}`))
    }

    once()
  })
}

module.exports = { postJson, UA }
