import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockKv = { get: vi.fn(), set: vi.fn() };
vi.mock("@vercel/kv", () => ({ kv: mockKv }));

describe("cache", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns null from getCached when KV env vars are not set", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    vi.resetModules();
    const { getCached } = await import("./cache.js");

    const result = await getCached("some-key");

    expect(result).toBeNull();
    expect(mockKv.get).not.toHaveBeenCalled();
  });

  it("no-ops setCached when KV env vars are not set", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    vi.resetModules();
    const { setCached } = await import("./cache.js");

    await setCached("some-key", { a: 1 }, 60);

    expect(mockKv.set).not.toHaveBeenCalled();
  });

  it("reads through @vercel/kv when configured", async () => {
    process.env.KV_REST_API_URL = "https://example.kv";
    process.env.KV_REST_API_TOKEN = "token";
    vi.resetModules();
    mockKv.get.mockResolvedValue({ cached: true });
    const { getCached } = await import("./cache.js");

    const result = await getCached("some-key");

    expect(result).toEqual({ cached: true });
    expect(mockKv.get).toHaveBeenCalledWith("some-key");
  });

  it("writes through @vercel/kv with a TTL when configured", async () => {
    process.env.KV_REST_API_URL = "https://example.kv";
    process.env.KV_REST_API_TOKEN = "token";
    vi.resetModules();
    const { setCached } = await import("./cache.js");

    await setCached("some-key", { a: 1 }, 3600);

    expect(mockKv.set).toHaveBeenCalledWith("some-key", { a: 1 }, { ex: 3600 });
  });
});
