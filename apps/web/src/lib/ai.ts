export { endpoint } from '../../../desktop/src/lib/ai-policy.mjs'

export const presets = [
  ['DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-v4-pro'],
  ['通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
  ['智谱 GLM', 'https://open.bigmodel.cn/api/paas/v4', 'glm-5.4'],
  ['Kimi 国际', 'https://api.moonshot.ai/v1', 'kimi-k3.1-pro'],
  ['硅基流动', 'https://api.siliconflow.cn/v1', 'Qwen/Qwen3-8B'],
  ['OpenAI', 'https://api.openai.com/v1', 'gpt-4.1-mini'],
  ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.5-flash'],
  ['Mistral', 'https://api.mistral.ai/v1', 'mistral-small-latest'],
  ['Groq', 'https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b'],
  ['OpenRouter', 'https://openrouter.ai/api/v1', 'openrouter/auto']
]

export type Profile = { id: string; name: string; url: string; model: string }
export type Chunk = { id: string; text: string }
export interface AIService {
  save(input: { id: string; url: string; key: string }): Promise<void>
  remove(input: { id: string }): Promise<void>
  listen(callback: (chunk: Chunk) => void): Promise<() => void> | (() => void)
  start(input: { id: string; url: string; body: string }): Promise<void>
  stop(input: { id: string }): Promise<void>
}

export function redactAI(text: string, name = '') {
  const clean = name.trim() ? text.split(name.trim()).join('[姓名]') : text
  return clean
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[令牌]')
    .replace(/https?:\/\/[^\s]+/gi, '[链接]')
    .replace(/(?:authorization|cookie|password|passwd|access[_-]?token|token|api[_-]?key|stuenc|ticket|jsessionid|密钥|密码|学号|姓名|身份证号?)\s*[:=：]\s*[^\n]+/gi, '[敏感信息]')
    .replace(/(?:bearer\s+|sk-|sk_|AIza)[\w./+=-]+/gi, '[密钥]')
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, '[邮箱]')
    .replace(/\d{6,}X?/gi, '[编号]')
}

// Preserve incomplete lines between network reads, including CRLF split across chunks.
export function createChatReader(append: (answer: string, summary: string) => void) {
  let pending = ''
  let finished = false
  let received = false
  function event(raw: string) {
    if (finished || !raw.trim()) return
    if (raw.trim() === '[DONE]') { finished = true; return }
    const json = JSON.parse(raw)
    if (json.error) throw new Error('AI response error')
    const choice = json.choices?.[0]
    const part = choice?.delta ?? choice?.message
    const answer = part?.content
    const summary = part?.reasoning_summary ?? part?.reasoning_content ?? part?.reasoning
    if (typeof answer === 'string' && answer) received = true
    append(typeof answer === 'string' ? answer : '', typeof summary === 'string' ? summary : '')
    if (choice?.finish_reason || choice?.message) finished = true
  }
  function push(text: string) {
    pending += text
    while (pending.includes('\n')) {
      const at = pending.indexOf('\n')
      const line = pending.slice(0, at).trim()
      pending = pending.slice(at + 1)
      if (line.startsWith('data:')) event(line.slice(5))
      else if (line.startsWith('{')) event(line)
    }
  }
  return { push, finish() {
    push('\n')
    if (!received || !finished) throw new Error('Incomplete AI response')
  } }
}
