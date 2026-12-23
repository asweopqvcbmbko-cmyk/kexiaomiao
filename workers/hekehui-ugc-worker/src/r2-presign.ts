/**
 * 零依赖 Cloudflare R2 S3 预签名 PUT URL 生成器（纯 WebCrypto AWS Signature Version 4）
 * 浏览器 / App 可直接 PUT 到 `https://<accountId>.r2.cloudflarestorage.com/<bucket>/<key>`，
 * 彻底绕开 Worker 内存二次中转，提升大文件上传速度与稳定性。
 */

export interface R2PresignPutParams {
  accountId: string
  bucket: string
  objectKey: string
  accessKeyId: string
  secretAccessKey: string
  expiresSeconds?: number
  now?: Date
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
}

function encodeObjectPath(bucket: string, objectKey: string): string {
  const segments = [bucket, ...objectKey.replace(/^\/+/, '').split('/')].map(encodeRfc3986)
  return `/${segments.join('/')}`
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function hmacRaw(key: ArrayBuffer | Uint8Array | string, message: string): Promise<ArrayBuffer> {
  const keyBytes = typeof key === 'string' ? new TextEncoder().encode(key) : key
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message))
}

async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message))
  return toHex(digest)
}

function formatAmzTimestamps(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8)
  }
}

export async function createR2PresignedPutUrl(params: R2PresignPutParams): Promise<string> {
  const region = 'auto'
  const service = 's3'
  const expires = Math.min(3600, Math.max(60, Math.floor(params.expiresSeconds ?? 600)))
  const now = params.now ?? new Date()
  const { amzDate, dateStamp } = formatAmzTimestamps(now)

  const host = `${params.accountId.trim()}.r2.cloudflarestorage.com`
  const canonicalUri = encodeObjectPath(params.bucket.trim(), params.objectKey)
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`

  const queryPairs: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId.trim()}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host']
  ]
  queryPairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

  const canonicalQuery = queryPairs
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&')

  const canonicalHeaders = `host:${host}\n`
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD'
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest)
  ].join('\n')

  const kDate = await hmacRaw(`AWS4${params.secretAccessKey.trim()}`, dateStamp)
  const kRegion = await hmacRaw(kDate, region)
  const kService = await hmacRaw(kRegion, service)
  const kSigning = await hmacRaw(kService, 'aws4_request')
  const signature = toHex(await hmacRaw(kSigning, stringToSign))

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}
