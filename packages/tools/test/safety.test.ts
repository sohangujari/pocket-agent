import { afterEach, describe, expect, it, vi } from "vitest";
import { assertPublicUrl, isPrivateAddress, safeFetch } from "../src/helpers.ts";
import { buildRegistry } from "../src/index.ts";

afterEach(() => vi.unstubAllGlobals());

describe("SSRF guard", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1",
  ])("blocks %s", (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each(["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111"])("allows %s", (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );

  it.each([
    "http://127.0.0.1/",
    "http://2130706433/", // decimal 127.0.0.1
    "http://[::ffff:127.0.0.1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost:3000/",
    "file:///etc/passwd",
  ])("rejects %s", async (url) => {
    await expect(assertPublicUrl(url)).rejects.toThrow();
  });

  it("re-checks redirects instead of following them blindly", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(safeFetch("http://93.184.216.34/")).rejects.toThrow(/Blocked host/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("follows a redirect to another public host", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "http://1.1.1.1/x" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await safeFetch("http://93.184.216.34/");
    expect(await res.text()).toBe("ok");
    expect(String(fetchMock.mock.calls[1][0])).toBe("http://1.1.1.1/x");
  });
});

/** PRD §7.4: keep tool risk in code and the risk table in docs/PRD.md in sync. */
describe("tool risk policy", () => {
  const needsApproval = [
    "memory_add", "memory_update", "memory_remove",
    "skill_create", "skill_update",
    "schedule_create", "schedule_delete",
  ];

  it("persistent self-change tools need approval under APPROVAL_MODE=writes", () => {
    const registry = buildRegistry();
    for (const name of needsApproval) expect(registry.get(name)?.risk, name).toBe("caution");
    expect(registry.get("terminal")?.risk).toBe("dangerous");
  });

  it("everything else runs without approval", () => {
    const gated = new Set([...needsApproval, "terminal", "http_request"]);
    for (const tool of buildRegistry().all()) {
      if (!gated.has(tool.name)) expect(tool.risk, tool.name).toBe("safe");
    }
  });

  it("http_request needs approval only for non-GET", () => {
    const tool = buildRegistry().get("http_request")!;
    expect(tool.riskOf?.({ method: "GET" })).toBe("safe");
    expect(tool.riskOf?.({ method: "POST" })).toBe("caution");
  });
});
