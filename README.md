# @trustedrouter/ai-sdk-provider

The [TrustedRouter](https://trustedrouter.com) provider for the [AI SDK](https://ai-sdk.dev) gives you 1,000+ models through one OpenAI-compatible API, with per-request routing and privacy controls and an attested gateway.

## Install

Requires AI SDK 7 and Node.js 22 or later.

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
```

Or configure an instance explicitly:

```ts
import { createTrustedRouter } from '@trustedrouter/ai-sdk-provider';

const trustedrouter = createTrustedRouter({
  apiKey: process.env.TRUSTEDROUTER_API_KEY,
  // EU region: baseURL: 'https://api-europe-west4.quillrouter.com/v1',
  appName: 'My App', // sent as X-Title
  appUrl: 'https://example.com', // sent as HTTP-Referer
});
```

Settings: `apiKey`, `baseURL` (default `https://api.trustedrouter.com/v1`), `appName`, `appUrl`, `supportsStructuredOutputs` (default `true`; set `false` for models that only accept JSON mode), `headers`, `fetch`.

`streamText`, tool calls and structured output work as with any AI SDK provider. Embeddings: `trustedrouter.embeddingModel('openai/text-embedding-3-small')`.

## Routing controls

Anything under `providerOptions.trustedrouter` is sent in the request body. Use `provider` to pin a provider, turn off fallbacks, or set a privacy floor:

```ts
await generateText({
  model: trustedrouter('deepseek/deepseek-v4-flash'),
  prompt: 'Hello',
  providerOptions: {
    trustedrouter: { provider: { only: ['deepseek'], allow_fallbacks: false } },
  },
});
```

See [routing and privacy controls](https://trustedrouter.com/docs/simple-start) for every option.

## Batches

This provider has no calls for batches. To create and read encrypted batches from JavaScript or TypeScript, use [`@lore-hex/trusted-router`](https://www.npmjs.com/package/@lore-hex/trusted-router): see [the batch guide](https://trustedrouter.com/docs/batch).

## Provider metadata

For language model calls, `providerMetadata.trustedrouter` (type `TrustedRouterMetadata`) reports:

| Field | Meaning |
| --- | --- |
| `provider` | Upstream provider that served the request |
| `model` | Model that served it |
| `endpoint` | Route used, e.g. `deepseek/deepseek-v4-flash@parasail/prepaid` |
| `generationId` | Generation id (non-streaming calls only) |
| `fallbackAttempts` | Fallbacks tried before success |
| `cost` | Billed cost in USD |

With `streamText`, read it from `await result.providerMetadata` after the stream ends.

Models: [trustedrouter.com/models](https://trustedrouter.com/models).

## Develop

```bash
npm ci
npm test        # mocked unit tests
npm run build
TRUSTEDROUTER_API_KEY=... npm run live   # live end-to-end check, well under $0.01
```

## License

MIT
