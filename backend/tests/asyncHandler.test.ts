import { describe, expect, it } from "vitest";
import { Router } from "express";
import { asyncHandler, wrapRouterAsync } from "../src/shared/middleware/asyncHandler.js";

describe("asyncHandler", () => {
  it("forwards rejected promises to next", async () => {
    const err = new Error("boom");
    const handler = asyncHandler(async () => {
      throw err;
    });
    let caught: unknown;
    await new Promise<void>((resolve) => {
      handler({} as never, {} as never, (e) => {
        caught = e;
        resolve();
      });
    });
    expect(caught).toBe(err);
  });

  it("wrapRouterAsync marks route handlers", async () => {
    const router = Router();
    router.get("/x", async () => {
      throw new Error("route-fail");
    });
    wrapRouterAsync(router);
    const layer = (router as unknown as { stack: Array<{ route?: { stack: Array<{ handle: Function }> } }> })
      .stack[0];
    const handle = layer.route!.stack[0].handle;
    let caught: unknown;
    await new Promise<void>((resolve) => {
      handle({} as never, {} as never, (e: unknown) => {
        caught = e;
        resolve();
      });
    });
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("route-fail");
  });
});
