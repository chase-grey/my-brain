export type TextBlock = { type: 'text'; text: string }
export type ToolUseBlock = { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
export type ToolResultBlock = { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
type Base64Source = { type: 'base64'; media_type: string; data: string }
export type ImageBlock = { type: 'image'; source: Base64Source }
export type DocumentBlock = { type: 'document'; source: Base64Source; title?: string }
export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock | ImageBlock | DocumentBlock
export type AnthropicMessage = { role: 'user' | 'assistant'; content: string | ContentBlock[] }
export type AnthropicTool = {
  name: string
  description: string
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
}
export type MessagesRequest = { model: string; system?: string; messages: AnthropicMessage[]; tools?: AnthropicTool[]; max_tokens?: number; output_config?: { effort: string } }
export type MessagesResponse = { id: string; content: ContentBlock[]; stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' | string }

/** A failed model call. `service` names who answered, for the message the chat shows. */
export class AnthropicError extends Error {
  constructor(readonly status: number, readonly responseBody: string, readonly service = 'anthropic') {
    super(`${service} returned ${status}`)
  }

  /** Why the service turned the request down, in its own words, when it said. */
  get reason(): string | undefined {
    try {
      const body = JSON.parse(this.responseBody) as { error?: { message?: unknown } | string; message?: unknown }
      const said = typeof body.error === 'string' ? body.error : body.error?.message ?? body.message
      return typeof said === 'string' && said.trim() ? said.trim().slice(0, 300) : undefined
    } catch {
      return undefined
    }
  }
}

const isThinking = (block: ContentBlock) => (block.type as string) === 'thinking' || (block.type as string) === 'redacted_thinking'

export function carriesThinking(messages: AnthropicMessage[]): boolean {
  return messages.some((message) => typeof message.content !== 'string' && message.content.some(isThinking))
}

/**
 * The conversation without the models' own reasoning. A model's reasoning is tied to the tools and the messages it was
 * written against, and the api refuses a request that sends it back after either has changed; without it the request
 * is taken as it stands.
 */
export function withoutThinking(messages: AnthropicMessage[]): AnthropicMessage[] {
  return messages.map((message) => typeof message.content === 'string' ? message : { ...message, content: message.content.filter((block) => !isThinking(block)) })
}

/** What the companion needs from a model service, whichever wire it speaks. */
export interface ChatClient {
  createMessage(request: MessagesRequest): Promise<MessagesResponse>
}

/** Fable's safety classifiers can decline a request. A benign one flagged by mistake is run again on another model by the api, instead of coming back with nothing said. */
const takesFallbacks = (model: string) => /^claude-fable-5-[12]/.test(model)

/** A ceiling, not a target. A model's thinking counts against it, so a low one cuts a reply off mid-sentence. */
const replyCeiling = 16_000

export class AnthropicClient implements ChatClient {
  constructor(
    private readonly apiKey: string,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly baseUrl = 'https://api.anthropic.com/v1',
  ) {}

  async createMessage(request: MessagesRequest): Promise<MessagesResponse> {
    const fallbacks = takesFallbacks(request.model)
    const response = await this.fetcher(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
        ...(fallbacks ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify({ max_tokens: replyCeiling, ...request, ...(fallbacks ? { fallbacks: 'default' } : {}) }),
    })
    if (!response.ok) throw new AnthropicError(response.status, await response.text())
    return await response.json() as MessagesResponse
  }
}

export function textOf(content: ContentBlock[]): string {
  return content.filter((block): block is TextBlock => block.type === 'text').map((block) => block.text).join('\n').trim()
}

export function toolUses(content: ContentBlock[]): ToolUseBlock[] {
  return content.filter((block): block is ToolUseBlock => block.type === 'tool_use')
}
