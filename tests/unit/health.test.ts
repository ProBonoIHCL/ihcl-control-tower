import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, database } = vi.hoisted(() => ({
  query: vi.fn(),
  database: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getDatabase: database }));
import { GET } from "../../src/app/api/health/route";

describe("database health route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    database.mockReturnValue({ $queryRaw: query });
  });
  it("performs a SQL probe and only reports success for the expected result", async () => {
    query.mockResolvedValue([{ result: 1 }]);
    const response = await GET();
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0][0]).toBe("SELECT 1 AS result");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });
  it("returns 503 without leaking connection diagnostics", async () => {
    query.mockRejectedValue(
      new Error("postgresql://user:secret@private-host/db"),
    );
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  });
  it("handles missing configuration", async () => {
    database.mockImplementation(() => {
      throw new Error("missing environment");
    });
    expect((await GET()).status).toBe(503);
  });
  it("does not interpret an unexpected probe result as healthy", async () => {
    query.mockResolvedValue([]);
    expect((await GET()).status).toBe(503);
  });
});
