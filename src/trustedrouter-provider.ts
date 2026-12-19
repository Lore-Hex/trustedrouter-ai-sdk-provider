import {
  createOpenAICompatible,
  type MetadataExtractor,
  type OpenAICompatibleProvider,
} from '@ai-sdk/openai-compatible';
import {
  type FetchFunction,
  loadApiKey,
  withoutTrailingSlash,
} from '@ai-sdk/provider-utils';

/**
 * TrustedRouter chat model IDs. Any ID from https://trustedrouter.com/models
 * works; the listed router aliases get autocomplete.
 */
export type TrustedRouterChatModelId =
  | 'trustedrouter/auto'
  | 'trustedrouter/cheap'
  | 'trustedrouter/fast'
  | 'trustedrouter/zdr'
  | 'trustedrouter/eu'
  | 'trustedrouter/trusted'
  | 'trustedrouter/verified'
  | (string & {});

export type TrustedRouterEmbeddingModelId = (string & {});

export interface TrustedRouterProviderSettings {
  /**
   * TrustedRouter API key. Defaults to the `TRUSTEDROUTER_API_KEY`
   * environment variable.
   */
  apiKey?: string;

  /**
   * Base URL for API calls. Defaults to `https://api.trustedrouter.com/v1`.
   * Use a regional or Verified-only host here if you need one.
   */
  baseURL?: string;

  /**
   * Your app's URL, sent as `HTTP-Referer` for app attribution.
   */
  appUrl?: string;

  /**
   * Your app's name, sent as `X-Title` for app attribution.
   */
  appName?: string;

  /**
   * Whether to send JSON schemas for structured output (`response_format:
   * json_schema`). Defaults to `true`. Set to `false` for models that only
   * accept `json_object`.
   */
  supportsStructuredOutputs?: boolean;

  /**
   * Extra headers to send with every request.
   */
  headers?: Record<string, string>;

  /**
   * Custom fetch implementation, for example for testing or middleware.
   */
  fetch?: FetchFunction;
}

export type TrustedRouterProvider = OpenAICompatibleProvider<
  TrustedRouterChatModelId,
  string,
  TrustedRouterEmbeddingModelId,
  string,
  'trustedrouter'
>;

/**
 * TrustedRouter reports routing and billing details inside `usage`:
 * `usage.provider_usage` names the upstream that served the request, and
 * `usage.total_cost_microdollars` is the billed cost.
 */
type TrustedRouterUsage = {
  cost?: unknown;
  total_cost_microdollars?: unknown;
  cost_microdollars?: unknown;
  provider_usage?: {
    selected_provider?: unknown;
    selected_model?: unknown;
    selected_endpoint?: unknown;
    generation_id?: unknown;
    fallback_attempt_count?: unknown;
  };
};

export type TrustedRouterMetadata = {
  provider?: string;
  model?: string;
  endpoint?: string;
  generationId?: string;
  fallbackAttempts?: number;
  /** Billed cost in USD. */
  cost?: number;
};

function toMetadata(usage: TrustedRouterUsage | undefined): TrustedRouterMetadata {
  const metadata: TrustedRouterMetadata = {};
  const p = usage?.provider_usage;
  if (typeof p?.selected_provider === 'string') metadata.provider = p.selected_provider;
  if (typeof p?.selected_model === 'string') metadata.model = p.selected_model;
  if (typeof p?.selected_endpoint === 'string') metadata.endpoint = p.selected_endpoint;
  if (typeof p?.generation_id === 'string') metadata.generationId = p.generation_id;
  if (typeof p?.fallback_attempt_count === 'number') metadata.fallbackAttempts = p.fallback_attempt_count;

  const micro =
    typeof usage?.total_cost_microdollars === 'number'
      ? usage.total_cost_microdollars
      : typeof usage?.cost_microdollars === 'number'
        ? usage.cost_microdollars
        : undefined;
  if (micro !== undefined) metadata.cost = micro / 1_000_000;
  else if (typeof usage?.cost === 'number') metadata.cost = usage.cost;
  return metadata;
}

function usageOf(body: unknown): TrustedRouterUsage | undefined {
  const usage = (body as { usage?: unknown } | undefined)?.usage;
  return usage != null && typeof usage === 'object' ? (usage as TrustedRouterUsage) : undefined;
}

const wrap = (metadata: TrustedRouterMetadata) =>
  Object.keys(metadata).length > 0 ? { trustedrouter: metadata } : undefined;

/**
 * Surfaces which upstream served the request, and its cost, on
 * `providerMetadata.trustedrouter`.
 */
const trustedRouterMetadataExtractor: MetadataExtractor = {
  extractMetadata: async ({ parsedBody }) => wrap(toMetadata(usageOf(parsedBody))),
  createStreamExtractor: () => {
    // Merge across chunks so a later partial usage object can't erase
    // fields reported earlier.
    const metadata: TrustedRouterMetadata = {};
    return {
      processChunk(parsedChunk: unknown) {
        Object.assign(metadata, toMetadata(usageOf(parsedChunk)));
      },
      buildMetadata: () => wrap(metadata),
    };
  },
};

/**
 * Create a TrustedRouter provider instance.
 */
export function createTrustedRouter(
  options: TrustedRouterProviderSettings = {},
): TrustedRouterProvider {
  const baseURL =
    withoutTrailingSlash(options.baseURL) || 'https://api.trustedrouter.com/v1';

  // Lower-case keys so a caller's `x-title` overrides `appName` instead of
  // producing a duplicate header.
  const headers: Record<string, string> = {};
  if (options.appUrl) headers['http-referer'] = options.appUrl;
  if (options.appName) headers['x-title'] = options.appName;
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    headers[key.toLowerCase()] = value;
  }

  return createOpenAICompatible<
    TrustedRouterChatModelId,
    string,
    TrustedRouterEmbeddingModelId,
    string,
    'trustedrouter'
  >({
    name: 'trustedrouter',
    baseURL,
    // Resolved per request so a missing key fails at call time, not import time.
    apiKey: () =>
      loadApiKey({
        apiKey: options.apiKey,
        environmentVariableName: 'TRUSTEDROUTER_API_KEY',
        description: 'TrustedRouter',
      }),
    headers,
    fetch: options.fetch,
    includeUsage: true,
    supportsStructuredOutputs: options.supportsStructuredOutputs ?? true,
    metadataExtractor: trustedRouterMetadataExtractor,
  });
}

/**
 * Default TrustedRouter provider instance. Reads `TRUSTEDROUTER_API_KEY`.
 */
export const trustedrouter = createTrustedRouter();
