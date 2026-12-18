import type { NextFunction, Request, RequestHandler, Response, Router } from "express";

export type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => unknown | Promise<unknown>;

type MarkedHandler = RequestHandler & { __asyncWrapped?: boolean };

/** Forward rejected promises from async route handlers to Express error middleware. */
export function asyncHandler(fn: AsyncRequestHandler): RequestHandler {
  const wrapped: MarkedHandler = (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
  wrapped.__asyncWrapped = true;
  return wrapped;
}

type RouteLayer = {
  route?: {
    stack: Array<{ handle: RequestHandler }>;
  };
};

/**
 * Wrap every route handler already registered on a Router so async rejections
 * reach the central error handler — without rewriting each route file.
 */
export function wrapRouterAsync(router: Router): Router {
  const stack = (router as unknown as { stack?: RouteLayer[] }).stack;
  if (!Array.isArray(stack)) return router;

  for (const layer of stack) {
    if (!layer.route?.stack) continue;
    for (const layerHandler of layer.route.stack) {
      const original = layerHandler.handle as MarkedHandler;
      if (typeof original !== "function" || original.__asyncWrapped) continue;
      layerHandler.handle = asyncHandler(original as AsyncRequestHandler);
    }
  }

  return router;
}
