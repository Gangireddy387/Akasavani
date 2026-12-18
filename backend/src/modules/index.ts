import type { Express } from "express";
import authRoutes from "./auth/auth.routes.js";
import feedRoutes from "./feed/feed.routes.js";
import circlesRoutes from "./circles/circles.routes.js";
import jobsRoutes from "./jobs/jobs.routes.js";
import eventsRoutes from "./events/events.routes.js";
import civicRoutes from "./civic/civic.routes.js";
import healthRoutes from "./health/health.routes.js";
import iceRoutes from "./health/ice.routes.js";
import adminRoutes from "./admin/admin.routes.js";
import uploadsRoutes from "./uploads/uploads.routes.js";
import liveRoutes from "./live/live.routes.js";
import chatRoutes from "./chat/chat.routes.js";
import radioRoutes from "./radio/radio.routes.js";
import alertsRoutes from "./alerts/alerts.routes.js";
import classifiedsRoutes from "./classifieds/classifieds.routes.js";
import notificationsRoutes from "./notifications/notifications.routes.js";

/** Registers every feature module under /api/* */
export function registerModules(app: Express): void {
  app.use("/api/health", healthRoutes);
  app.use("/api/webrtc/ice", iceRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/posts", feedRoutes);
  app.use("/api/circles", circlesRoutes);
  app.use("/api/jobs", jobsRoutes);
  app.use("/api/events", eventsRoutes);
  app.use("/api/civic", civicRoutes);
  app.use("/api/alerts", alertsRoutes);
  app.use("/api/classifieds", classifiedsRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/live", liveRoutes);
  app.use("/api/chat", chatRoutes);
  app.use("/api/radio", radioRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/uploads", uploadsRoutes);
}
