import type { Express, Router } from "express";
import { wrapRouterAsync } from "../shared/middleware/asyncHandler.js";
import authRoutes from "./auth/auth.routes.js";
import feedRoutes from "./feed/feed.routes.js";
import circlesRoutes from "./circles/circles.routes.js";
import jobsRoutes from "./jobs/jobs.routes.js";
import eventsRoutes from "./events/events.routes.js";
import civicRoutes from "./civic/civic.routes.js";
import healthRoutes from "./health/health.routes.js";
import iceRoutes from "./health/ice.routes.js";
import locationRoutes from "./location/location.routes.js";
import adminRoutes from "./admin/admin.routes.js";
import uploadsRoutes from "./uploads/uploads.routes.js";
import liveRoutes from "./live/live.routes.js";
import chatRoutes from "./chat/chat.routes.js";
import radioRoutes from "./radio/radio.routes.js";
import alertsRoutes from "./alerts/alerts.routes.js";
import classifiedsRoutes from "./classifieds/classifieds.routes.js";
import notificationsRoutes from "./notifications/notifications.routes.js";
import safetyRoutes from "./safety/safety.routes.js";
import followsRoutes from "./follows/follows.routes.js";
import pressRoutes from "./press/press.routes.js";
import analyticsRoutes from "./analytics/analytics.routes.js";
import localRoutes from "./local/local.routes.js";
import earningsRoutes from "./earnings/earnings.routes.js";
import adsRoutes from "./ads/ads.routes.js";

function mount(app: Express, base: string, router: Router) {
  app.use(base, wrapRouterAsync(router));
}

/** Registers every feature module under /api/* */
export function registerModules(app: Express): void {
  mount(app, "/api/health", healthRoutes);
  mount(app, "/api/webrtc/ice", iceRoutes);
  mount(app, "/api/location", locationRoutes);
  mount(app, "/api/auth", authRoutes);
  mount(app, "/api/posts", feedRoutes);
  mount(app, "/api/circles", circlesRoutes);
  mount(app, "/api/jobs", jobsRoutes);
  mount(app, "/api/events", eventsRoutes);
  mount(app, "/api/civic", civicRoutes);
  mount(app, "/api/alerts", alertsRoutes);
  mount(app, "/api/classifieds", classifiedsRoutes);
  mount(app, "/api/notifications", notificationsRoutes);
  mount(app, "/api/safety", safetyRoutes);
  mount(app, "/api/follows", followsRoutes);
  mount(app, "/api/press", pressRoutes);
  mount(app, "/api/live", liveRoutes);
  mount(app, "/api/chat", chatRoutes);
  mount(app, "/api/radio", radioRoutes);
  mount(app, "/api/admin", adminRoutes);
  mount(app, "/api/uploads", uploadsRoutes);
  mount(app, "/api/analytics", analyticsRoutes);
  mount(app, "/api/local", localRoutes);
  mount(app, "/api/earnings", earningsRoutes);
  mount(app, "/api/ads", adsRoutes);
}
