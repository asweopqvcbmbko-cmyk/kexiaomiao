/** 支付宝官方扫一扫与 U净洗衣小程序精确协议白名单（免二次扫码） */
export const ALIPAY_SCAN = 'alipays://platformapi/startapp?appId=10000007'
export const UJING_ALIPAY_APP = 'alipays://platformapi/startapp?appId=2021002174638299&page=pages%2Fhome%2Fhome'
export const ALLOWED_ALIPAY_URLS = [ALIPAY_SCAN, UJING_ALIPAY_APP] as const

export function isAllowedAlipayUrl(url: string | undefined): boolean {
  return Boolean(url && (ALLOWED_ALIPAY_URLS as readonly string[]).includes(url))
}
