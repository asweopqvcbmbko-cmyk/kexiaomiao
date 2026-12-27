import test from 'node:test'
import assert from 'node:assert/strict'
import { ALIPAY_SCAN, UJING_ALIPAY_APP, isAllowedAlipayUrl } from '../src/lib/alipay-shortcuts.ts'

test('isAllowedAlipayUrl allows only exact Alipay scan and Ujing mini-program URLs', () => {
  assert.equal(isAllowedAlipayUrl(ALIPAY_SCAN), true)
  assert.equal(isAllowedAlipayUrl(UJING_ALIPAY_APP), true)
  assert.equal(isAllowedAlipayUrl('alipays://platformapi/startapp?appId=99999999'), false)
  assert.equal(isAllowedAlipayUrl(UJING_ALIPAY_APP + '&extra=1'), false)
  assert.equal(isAllowedAlipayUrl(''), false)
  assert.equal(isAllowedAlipayUrl(undefined), false)
})
