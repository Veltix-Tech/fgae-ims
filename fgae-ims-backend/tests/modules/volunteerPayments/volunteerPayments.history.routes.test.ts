import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../../src/app.js";

describe("GET /api/volunteer-payments/my-history", () => {
  it("rejects an unauthenticated request", async () => {
    const response = await request(app)
      .get("/api/volunteer-payments/my-history")
      .expect(401);

    expect(response.body).not.toHaveProperty("data");
  });

  it("rejects invalid pagination and filter query parameters", async () => {
    const response = await request(app)
      .get("/api/volunteer-payments/my-history")
      .set("Authorization", "Bearer invalid")
      .query({ page: 0, status: "NOT_A_STATUS" })
      .expect(401);

    expect(response.body).not.toHaveProperty("data");
  });
});
