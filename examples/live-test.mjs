// Live end-to-end check against api.trustedrouter.com. Needs TRUSTEDROUTER_API_KEY.
// Cost: well under $0.01 (cheap routes, tiny prompts).
import { embed, generateText, Output, stepCountIs, streamText, tool } from 'ai';
import { z } from 'zod';
import { createTrustedRouter } from '../dist/index.js';

const tr = createTrustedRouter({ appName: 'ai-sdk-provider live test' });
const model = process.env.TR_MODEL ?? 'deepseek/deepseek-v4-flash';
const results = [];
const check = async (name, fn) => {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
  } catch (e) {
    results.push({ name, ok: false, detail: String(e?.message ?? e).slice(0, 400) });
  }
};

await check('generateText', async () => {
  const r = await generateText({ model: tr(model), prompt: 'Reply with exactly: PONG', maxOutputTokens: 256 });
  return { text: r.text, usage: r.usage, providerMetadata: r.providerMetadata,  };
});

await check('streamText', async () => {
  const r = streamText({ model: tr(model), prompt: 'Count from 1 to 5, comma separated.', maxOutputTokens: 256 });
  let text = '';
  for await (const t of r.textStream) text += t;
  return { text, usage: await r.usage, providerMetadata: await r.providerMetadata };
});

await check('tool call', async () => {
  const r = await generateText({
    model: tr(process.env.TR_TOOL_MODEL ?? 'deepseek/deepseek-v4-flash'),
    prompt: 'What is the weather in Paris? Use the tool, then answer in one sentence.',
    tools: {
      weather: tool({
        description: 'Get the weather for a city',
        inputSchema: z.object({ city: z.string() }),
        execute: async ({ city }) => ({ city, tempC: 18, sky: 'clear' }),
      }),
    },
    stopWhen: stepCountIs(3),
  });
  return { text: r.text, toolCalls: r.steps.flatMap((s) => s.toolCalls.map((c) => c.input)) };
});

await check('structured output', async () => {
  const r = await generateText({
    model: tr(process.env.TR_TOOL_MODEL ?? 'deepseek/deepseek-v4-flash'),
    prompt: 'Name the capital of France and its population in millions.',
    output: Output.object({ schema: z.object({ city: z.string(), populationMillions: z.number() }) }),
  });
  return r.output;
});

await check('provider routing (only deepseek, no fallbacks)', async () => {
  const r = await generateText({
    model: tr('deepseek/deepseek-v4-flash'),
    prompt: 'Reply with exactly: OK',
    maxOutputTokens: 256,
    providerOptions: { trustedrouter: { provider: { only: ['deepseek'], allow_fallbacks: false } } },
  });
  return { text: r.text, providerMetadata: r.providerMetadata };
});

await check('embedding', async () => {
  const r = await embed({ model: tr.embeddingModel(process.env.TR_EMBED_MODEL ?? 'openai/text-embedding-3-small'), value: 'hello' });
  return { dims: r.embedding.length, usage: r.usage };
});

console.log(JSON.stringify(results, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
