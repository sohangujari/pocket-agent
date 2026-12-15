import { describe, expect, it, vi } from "vitest";
import { testProviderConnection } from "../src/provider-test.ts";

describe("testProviderConnection", () => {
  it("lists models with the supplied key", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.example.com/v1/models");
      expect((init?.headers as Record<string, string>).authorization).toBe(
        "Bearer sk-test-secret-123",
      );
      return new Response(
        JSON.stringify({ data: [{ id: "gpt-a" }, { id: "gpt-b" }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const result = await testProviderConnection(
      {
        provider: "openai",
        baseUrl: "https://api.example.com/v1/",
        apiKey: "sk-test-secret-123",
      },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.ok).toBe(true);
    expect(result.method).toBe("models");
    expect(result.models).toEqual(["gpt-a", "gpt-b"]);
    expect(result.modelCount).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a rejected key without leaking it", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: "Invalid API key sk-secret-key-999" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );

    const result = await testProviderConnection(
      { provider: "openai", baseUrl: "https://api.example.com/v1", apiKey: "sk-secret-key-999" },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.status).toBe(401);
    expect(result.error).toContain("Authentication failed");
    expect(result.error).toContain("[key]");
    expect(result.error).not.toContain("sk-secret-key-999");
  });

  it("falls back to a one-token chat request when /models is missing", async () => {
    const calls: { url: string; method?: string; body?: Record<string, unknown> }[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (url.endsWith("/models")) return new Response("not found", { status: 404 });
      return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const result = await testProviderConnection(
      {
        provider: "custom",
        baseUrl: "http://localhost:11434/v1",
        apiKey: "",
        model: "tiny-model",
      },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.ok).toBe(true);
    expect(result.method).toBe("chat");
    expect(result.model).toBe("tiny-model");
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe("http://localhost:11434/v1/chat/completions");
    expect(calls[1].body).toMatchObject({
      model: "tiny-model",
      max_tokens: 1,
      stream: false,
    });
  });

  it("returns a readable error when the provider is unreachable", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("connect ECONNREFUSED");
    });

    const result = await testProviderConnection(
      { provider: "openai", baseUrl: "https://api.example.com/v1", apiKey: "sk-test-secret" },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.ok).toBe(false);
    expect(result.error).toContain("Could not reach the provider");
  });
});
