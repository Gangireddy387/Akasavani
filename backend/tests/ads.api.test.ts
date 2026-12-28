import { describe, expect, it } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { getAdSettings, normalizeCta } from "../src/modules/ads/ads.service.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("ad call-to-action numbers and links", () => {
  it("normalises Indian mobiles and only allows https links", () => {
    expect(normalizeCta("call", "098480 22338")).toBe("+919848022338");
    expect(normalizeCta("whatsapp", "+91 98480-22338")).toBe("+919848022338");
    expect(normalizeCta("call", "12345")).toBeNull();
    expect(normalizeCta("link", "https://shop.example/menu")).toBe("https://shop.example/menu");
    expect(normalizeCta("link", "http://shop.example")).toBeNull();
    expect(normalizeCta("none", "anything")).toBeNull();
  });
});

describe.skipIf(!dbUp)("local business ads", () => {
  it("runs an ad only after UPI payment and super admin approval", async () => {
    const district = `Adpur${Date.now()}`;
    const business = await registerTestUser(app, { district });
    const neighbour = await registerTestUser(app, { district });
    await setUserRole(String(neighbour.user.id), "admin");
    const boss = await registerTestUser(app);
    await setUserRole(String(boss.user.id), "super_admin");
    const before = await getAdSettings();

    try {
      const settings = await request(app)
        .put("/api/ads/admin/settings")
        .set(bearer(boss.token))
        .send({ pricePerDayRupees: 40, upiVpa: "akasavani@bank", upiName: "Akasavani Media" });
      expect(settings.status).toBe(200);

      const plans = await request(app).get("/api/ads/plans").set(bearer(business.token));
      expect(plans.body.plans).toContainEqual({ days: 7, amountPaise: 28000 });
      expect(plans.body.upiVpa).toBe("akasavani@bank");

      const badCta = await request(app)
        .post("/api/ads")
        .set(bearer(business.token))
        .send({ businessName: "Sri Tiffins", headline: "Hot idli every morning", ctaKind: "call", ctaValue: "123", days: 7 });
      expect(badCta.status).toBe(400);

      const created = await request(app)
        .post("/api/ads")
        .set(bearer(business.token))
        .send({
          businessName: "Sri Tiffins",
          headline: "Hot idli every morning",
          body: "Near the bus stand. Open 6am to 11am.",
          ctaKind: "whatsapp",
          ctaValue: "9848022338",
          days: 7,
        });
      expect(created.status).toBe(201);
      const ad = created.body.ad;
      expect(ad).toMatchObject({ status: "awaiting_payment", amountPaise: 28000, district, ctaValue: "+919848022338" });
      expect(created.body.payment.note).toBe(`AKS-AD-${ad.id}`);

      const notYet = await request(app).get("/api/ads").query({ district });
      expect(notYet.body.ads).toHaveLength(0);

      const paid = await request(app)
        .post(`/api/ads/${ad.id}/payment`)
        .set(bearer(business.token))
        .send({ reference: "412345678901" });
      expect(paid.status).toBe(200);
      expect(paid.body.ad.status).toBe("pending_review");

      const queue = await request(app).get("/api/ads/admin/list").set(bearer(boss.token));
      expect(queue.body.ads.map((a: { id: string }) => a.id)).toContain(ad.id);

      const denied = await request(app)
        .post(`/api/ads/admin/${ad.id}/review`)
        .set(bearer(neighbour.token))
        .send({ decision: "approve" });
      expect(denied.status).toBe(403);

      const approved = await request(app)
        .post(`/api/ads/admin/${ad.id}/review`)
        .set(bearer(boss.token))
        .send({ decision: "approve" });
      expect(approved.status).toBe(200);
      expect(approved.body.ad).toMatchObject({ status: "active", running: true });
      const days = (Date.parse(approved.body.ad.endsAt) - Date.parse(approved.body.ad.startsAt)) / 86_400_000;
      expect(Math.round(days)).toBe(7);

      const live = await request(app).get("/api/ads").query({ district });
      expect(live.body.ads).toHaveLength(1);
      expect(live.body.ads[0]).not.toHaveProperty("paymentRef");

      await request(app).post(`/api/ads/${ad.id}/impression`).expect(204);
      await request(app).post(`/api/ads/${ad.id}/click`).expect(204);
      const mine = await request(app).get("/api/ads/mine").set(bearer(business.token));
      expect(mine.body.ads[0]).toMatchObject({ id: ad.id, impressions: 1, clicks: 1 });

      const stopped = await request(app).post(`/api/ads/admin/${ad.id}/stop`).set(bearer(boss.token)).send({});
      expect(stopped.status).toBe(200);
      const gone = await request(app).get("/api/ads").query({ district });
      expect(gone.body.ads).toHaveLength(0);
    } finally {
      await query(
        `UPDATE ad_settings SET price_per_day_paise = $1, upi_vpa = $2, upi_name = $3 WHERE id = 1`,
        [before.pricePerDayPaise, before.upiVpa, before.upiName],
      );
    }
  });

  it("opens advertising with only a payment QR uploaded by the super admin", async () => {
    const business = await registerTestUser(app, { district: `Qrpur${Date.now()}` });
    const boss = await registerTestUser(app);
    await setUserRole(String(boss.user.id), "super_admin");
    const before = await getAdSettings();
    const qrPng = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const dataUrl = `data:image/png;base64,${qrPng.toString("base64")}`;

    try {
      await query(`UPDATE ad_settings SET upi_vpa = '', upi_qr_url = '' WHERE id = 1`);
      const closed = await request(app)
        .post("/api/ads")
        .set(bearer(business.token))
        .send({ businessName: "Lakshmi Stores", headline: "Fresh rice stock", ctaKind: "none", days: 7 });
      expect(closed.status).toBe(503);

      const notBoss = await request(app)
        .post("/api/ads/admin/settings/qr")
        .set(bearer(business.token))
        .send({ dataUrl });
      expect(notBoss.status).toBe(403);
      const notImage = await request(app)
        .post("/api/ads/admin/settings/qr")
        .set(bearer(boss.token))
        .send({ dataUrl: `data:image/png;base64,${Buffer.from("not an image at all, sorry").toString("base64")}` });
      expect(notImage.status).toBe(400);

      const uploaded = await request(app)
        .post("/api/ads/admin/settings/qr")
        .set(bearer(boss.token))
        .send({ dataUrl });
      expect(uploaded.status).toBe(201);
      expect(uploaded.body.settings.upiQrUrl).toMatch(/upi-qr-[\w-]+\.png/);

      const plans = await request(app).get("/api/ads/plans").set(bearer(business.token));
      expect(plans.body.upiQrUrl).toMatch(/upi-qr-[\w-]+\.png/);

      const created = await request(app)
        .post("/api/ads")
        .set(bearer(business.token))
        .send({ businessName: "Lakshmi Stores", headline: "Fresh rice stock", ctaKind: "none", days: 7 });
      expect(created.status).toBe(201);
      expect(created.body.payment.upiQrUrl).toMatch(/upi-qr-[\w-]+\.png/);

      const removed = await request(app).delete("/api/ads/admin/settings/qr").set(bearer(boss.token));
      expect(removed.body.settings.upiQrUrl).toBe("");
    } finally {
      await query(`UPDATE ad_settings SET upi_vpa = $1, upi_qr_url = $2 WHERE id = 1`, [
        before.upiVpa,
        before.upiQrUrl,
      ]);
    }
  });
});
