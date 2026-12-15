import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, providerConfigs } from "@pocket/db";
import { testProviderConnection } from "@pocket/core";
import { PROVIDER_MAP } from "@pocket/shared";
import { providerKeyEnv, serverEnv } from "@pocket/shared/env";
import { decryptSecret } from "@pocket/shared/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    provider?: string;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };

  const provider = body.provider ?? "";
  const preset = PROVIDER_MAP[provider];
  if (!preset) {
    return NextResponse.json({ error: "Unknown provider." }, { status: 400 });
  }

  const db = getDb();
  const [cfg] = await db
    .select()
    .from(providerConfigs)
    .where(eq(providerConfigs.provider, provider))
    .limit(1);

  const baseUrl = (body.baseUrl?.trim() || cfg?.baseUrl || preset.baseUrl || "").replace(
    /\/+$/,
    "",
  );
  if (!baseUrl) {
    return NextResponse.json(
      { error: "A base URL is required for a custom provider." },
      { status: 400 },
    );
  }
  if (!isHttpUrl(baseUrl)) {
    return NextResponse.json(
      { error: "The base URL must start with http:// or https://." },
      { status: 400 },
    );
  }

  // Prefer the key typed in the form, then the saved key, then the env fallback.
  let apiKey = body.apiKey?.trim() ?? "";
  if (!apiKey && cfg?.encryptedKey) {
    const master = serverEnv.masterKey;
    if (!master) {
      return NextResponse.json(
        { error: "MASTER_KEY is required to read the saved provider key." },
        { status: 500 },
      );
    }
    try {
      apiKey = decryptSecret(cfg.encryptedKey, master);
    } catch {
      return NextResponse.json(
        { error: "Could not decrypt the saved provider key. Re-enter it and save." },
        { status: 500 },
      );
    }
  }
  if (!apiKey) apiKey = providerKeyEnv(provider) ?? "";
  if (!apiKey && provider !== "custom") {
    return NextResponse.json({ error: "Add an API key first." }, { status: 400 });
  }

  const result = await testProviderConnection({
    provider,
    baseUrl,
    apiKey,
    model: body.model,
  });

  return NextResponse.json(result);
}
