# @trustedrouter/ai-sdk-provider

The [TrustedRouter](https://trustedrouter.com) provider for the [AI SDK](https://ai-sdk.dev) gives you 1,000+ models through one OpenAI-compatible API, with per-request routing and privacy controls and an attested gateway.

## Install

```bash
npm i @trustedrouter/ai-sdk-provider ai zod
```

Create a key in the [TrustedRouter console](https://trustedrouter.com/console/api-keys) and set `TRUSTEDROUTER_API_KEY`.

## Use

```ts
import { trustedrouter } from '@trustedrouter/ai-sdk-provider';
import { generateText } from 'ai';

const { text, providerMetadata } = await generateText({
  model: trustedrouter('deepseek/deepseek-v4-flash'),
  prompt: 'What is an attested gateway?',
});

console.log(providerMetadata?.trustedrouter); // { provider, model, endpoint, cost, ... }
```

Pin a provider or set a privacy floor with `providerOptions.trustedrouter.provider`:

```ts
await generateText({
  model: trustedrouter('deepseek/deepseek-v4-pro'),
  prompt: 'Hello',
  providerOptions: {
    trustedrouter: { provider: { only: ['deepseek'], allow_fallbacks: false } },
  },
});
```

Embeddings: `trustedrouter.embeddingModel('openai/text-embedding-3-small')`.

Settings for `createTrustedRouter()`: `apiKey`, `baseURL` (default `https://api.trustedrouter.com/v1`), `appName` / `appUrl` (sent as `X-Title` / `HTTP-Referer`), `supportsStructuredOutputs` (default `true`), `headers`, `fetch`.

Docs: [AI SDK provider page](https://ai-sdk.dev/providers/community-providers/trustedrouter) · [routing and privacy controls](https://trustedrouter.com/docs/simple-start) · [models](https://trustedrouter.com/models)

## Develop

```bash
npm install
npm test        # mocked unit tests
npm run build
TRUSTEDROUTER_API_KEY=... npm run live   # live end-to-end check, well under $0.01
```

MIT
