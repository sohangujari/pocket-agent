import { PROVIDER_MAP } from "@pocket/shared";

export type ProviderTestInput = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model?: string;
};

export type ProviderTestResult = {
  ok: boolean;
  latencyMs: number;
  method?: "models" | "chat";
  model?: string;
  models?: string[];
  modelCount?: number;
  status?: number;
  error?: string;
};

type FetchLike = typeof fetch;

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function redact(text: string, secret: string): string {
  if (secret.length < 6) return text;
  return text.split(secret).join("[key]");
}

function errorDetail(status: number, body: string, secret: string): string {
  let detail = body.trim();
  try {
    const json = JSON.parse(body) as {
      error?: string | { message?: string };
      message?: string;
    };
    const message =
      typeof json.error === "string" ? json.error : (json.error?.message ?? json.message);
    if (message) detail = message;
  } catch {
    /* not JSON */
  }
  detail = redact(detail.replace(/\s+/g, " ").trim(), secret).slice(0, 240);
  const prefix =
    status === 401 || status === 403
      ? `Authentication failed (${status})`
      : `Provider returned ${status}`;
  return detail ? `${prefix}: ${detail}` : prefix;
}

/**
 * Verify a provider key/URL. Tries the lightweight model list first; if the
 * provider doesn't implement it (404/405/501), sends a one-token chat request.
 */
export async function testProviderConnection(
  input: ProviderTestInput,
  fetchImpl: FetchLike = fetch,
): Promise<ProviderTestResult> {
  const started = Date.now();
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  const apiKey = input.apiKey.trim() || (input.provider === "custom" ? "not-needed" : "");
  const preset = PROVIDER_MAP[input.provider];

  const headers: Record<string, string> = {
    authorization: `Bearer ${apiKey}`,
    "HTTP-Referer": process.env.APP_URL ?? "http://localhost:3000",
    "X-Title": "Pocket Agent",
  };
  if (input.provider === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  }

  try {
    const res = await fetchImpl(joinUrl(baseUrl, "/models"), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(15_000),
    });

    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        data?: Array<{ id?: unknown }>;
      } | null;
      const models = Array.isArray(json?.data)
        ? json.data
            .map((entry) => entry?.id)
            .filter((id): id is string => typeof id === "string")
        : [];
      return {
        ok: true,
        latencyMs: Date.now() - started,
        method: "models",
        models: models.slice(0, 8),
        modelCount: models.length,
      };
    }

    if (res.status !== 404 && res.status !== 405 && res.status !== 501) {
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        latencyMs: Date.now() - started,
        status: res.status,
        error: errorDetail(res.status, body, apiKey),
      };
    }
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: `Could not reach the provider: ${
        error instanceof Error ? error.message : "network error"
      }`,
    };
  }

  // Fallback for providers without a compatible GET /models endpoint.
  const model = input.model?.trim() || preset?.models[0] || "";
  if (!model) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: "The provider did not list models. Enter a model id and try again.",
    };
  }

  try {
    const res = await fetchImpl(joinUrl(baseUrl, "/chat/completions"), {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
        stream: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        latencyMs: Date.now() - started,
        status: res.status,
        error: errorDetail(res.status, body, apiKey),
      };
    }

    return {
      ok: true,
      latencyMs: Date.now() - started,
      method: "chat",
      model,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: `Could not reach the provider: ${
        error instanceof Error ? error.message : "network error"
      }`,
    };
  }
}
