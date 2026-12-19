import { embed, generateText, Output, streamText } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createTrustedRouter } from './index';

type Captured = { url: string; headers: Record<string, string>; body: any };

function mockFetch(responder: (c: Captured) => Response) {
  const calls: Captured[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const c = { url: String(input), headers, body: JSON.parse(String(init?.body)) };
    calls.push(c);
    return responder(c);
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

const chatBody = (content: string, extra: object = {}) =>
  new Response(
    JSON.stringify({
      id: 'gen-1',
      object: 'chat.completion',
      created: 1,
      model: 'deepseek/deepseek-v4-flash',
      provider: 'deepseek',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 5,
        completion_tokens: 2,
        total_tokens: 7,
        total_cost_microdollars: 12,
        provider_usage: {
          selected_provider: 'parasail',
          selected_model: 'deepseek/deepseek-v4-flash',
          selected_endpoint: 'deepseek/deepseek-v4-flash@parasail/prepaid',
          generation_id: 'gen-1',
          fallback_attempt_count: 0,
        },
      },
      ...extra,
    }),
    { headers: { 'content-type': 'application/json' } },
  );

describe('createTrustedRouter', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('calls the TrustedRouter chat endpoint with the key and attribution headers', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('PONG'));
    const tr = createTrustedRouter({ apiKey: 'tr-test', appName: 'My App', appUrl: 'https://example.com', fetch });

    const result = await generateText({ model: tr('trustedrouter/auto'), prompt: 'Reply with PONG' });

    expect(result.text).toBe('PONG');
    expect(calls[0].url).toBe('https://api.trustedrouter.com/v1/chat/completions');
    expect(calls[0].headers.authorization).toBe('Bearer tr-test');
    expect(calls[0].headers['x-title']).toBe('My App');
    expect(calls[0].headers['http-referer']).toBe('https://example.com');
    expect(calls[0].body.model).toBe('trustedrouter/auto');
  });

  it('passes provider routing controls through providerOptions', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ apiKey: 'k', fetch });

    await generateText({
      model: tr('deepseek/deepseek-v4-flash'),
      prompt: 'hi',
      providerOptions: {
        trustedrouter: { provider: { only: ['deepseek'], allow_fallbacks: false, min_privacy: 'zdr' } },
      },
    });

    expect(calls[0].body.provider).toEqual({ only: ['deepseek'], allow_fallbacks: false, min_privacy: 'zdr' });
  });

  it('surfaces the serving provider and cost on providerMetadata', async () => {
    const { fetch } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ apiKey: 'k', fetch });

    const result = await generateText({ model: tr('trustedrouter/cheap'), prompt: 'hi' });

    expect(result.providerMetadata?.trustedrouter).toEqual({
      provider: 'parasail',
      model: 'deepseek/deepseek-v4-flash',
      endpoint: 'deepseek/deepseek-v4-flash@parasail/prepaid',
      generationId: 'gen-1',
      fallbackAttempts: 0,
      cost: 0.000012,
    });
  });

  it('lets caller headers override attribution headers case-insensitively', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ apiKey: 'k', appName: 'Default', headers: { 'X-TITLE': 'Override' }, fetch });

    await generateText({ model: tr('trustedrouter/auto'), prompt: 'hi' });

    expect(calls[0].headers['x-title']).toBe('Override');
  });

  it('can turn off json_schema structured output', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('{"city":"Paris"}'));
    const tr = createTrustedRouter({ apiKey: 'k', supportsStructuredOutputs: false, fetch });

    await generateText({
      model: tr('trustedrouter/auto'),
      prompt: 'Capital of France?',
      output: Output.object({ schema: z.object({ city: z.string() }) }),
    });

    expect(calls[0].body.response_format).toEqual({ type: 'json_object' });
  });

  it('sends json_schema for structured output', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('{"city":"Paris"}'));
    const tr = createTrustedRouter({ apiKey: 'k', fetch });

    const { output } = await generateText({
      model: tr('trustedrouter/auto'),
      prompt: 'Capital of France?',
      output: Output.object({ schema: z.object({ city: z.string() }) }),
    });

    expect(output).toEqual({ city: 'Paris' });
    expect(calls[0].body.response_format.type).toBe('json_schema');
  });

  it('streams text and requests usage', async () => {
    const sse = [
      { id: 'g', created: 1, model: 'm', choices: [{ index: 0, delta: { role: 'assistant', content: 'PO' } }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4, provider_usage: { selected_provider: 'groq' } } },
      { id: 'g', created: 1, model: 'm', choices: [{ index: 0, delta: { content: 'NG' }, finish_reason: 'stop' }] },
      { id: 'g', created: 1, model: 'm', choices: [], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5, total_cost_microdollars: 7, cost_status: 'final' } },
    ]
      .map((c) => `data: ${JSON.stringify(c)}\n\n`)
      .join('') + 'data: [DONE]\n\n';
    const { fetch, calls } = mockFetch(() => new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));
    const tr = createTrustedRouter({ apiKey: 'k', fetch });

    const result = streamText({ model: tr('trustedrouter/fast'), prompt: 'hi' });
    let text = '';
    for await (const t of result.textStream) text += t;

    expect(text).toBe('PONG');
    expect(calls[0].body.stream_options).toEqual({ include_usage: true });
    expect((await result.providerMetadata)?.trustedrouter).toEqual({ provider: 'groq', cost: 0.000007 });
  });

  it('calls the embeddings endpoint', async () => {
    const { fetch, calls } = mockFetch(
      () =>
        new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2], index: 0 }], usage: { prompt_tokens: 2 } }), {
          headers: { 'content-type': 'application/json' },
        }),
    );
    const tr = createTrustedRouter({ apiKey: 'k', fetch });

    const { embedding } = await embed({ model: tr.embeddingModel('openai/text-embedding-3-small'), value: 'hi' });

    expect(embedding).toEqual([0.1, 0.2]);
    expect(calls[0].url).toBe('https://api.trustedrouter.com/v1/embeddings');
  });

  it('honors a custom base URL and reads TRUSTEDROUTER_API_KEY', async () => {
    vi.stubEnv('TRUSTEDROUTER_API_KEY', 'from-env');
    const { fetch, calls } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ baseURL: 'https://api-europe-west4.quillrouter.com/v1/', fetch });

    await generateText({ model: tr('trustedrouter/eu'), prompt: 'hi' });

    expect(calls[0].url).toBe('https://api-europe-west4.quillrouter.com/v1/chat/completions');
    expect(calls[0].headers.authorization).toBe('Bearer from-env');
  });

  it('falls back to the default base URL when baseURL is empty', async () => {
    const { fetch, calls } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ apiKey: 'k', baseURL: '', fetch });

    await generateText({ model: tr('trustedrouter/auto'), prompt: 'hi' });

    expect(calls[0].url).toBe('https://api.trustedrouter.com/v1/chat/completions');
  });

  it('fails at call time, not import time, when no key is set', async () => {
    vi.stubEnv('TRUSTEDROUTER_API_KEY', undefined);
    const { fetch, calls } = mockFetch(() => chatBody('ok'));
    const tr = createTrustedRouter({ fetch });

    await expect(generateText({ model: tr('trustedrouter/auto'), prompt: 'hi' })).rejects.toThrow(/TRUSTEDROUTER_API_KEY/);
    expect(calls).toHaveLength(0);
  });
});
