import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createAccessToken } from "../auth/jwt";

const { db } = vi.hoisted(() => ({
  db: { article: { findFirst: vi.fn() }, user: { findUnique: vi.fn() } }
}));
vi.mock("../config/database", () => ({ prisma: db }));

describe("article preview", () => {
  it("filters stored HTML before delivering it to the Vue and legacy previews", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "editor-1", companyId: "company-1", role: "EDITOR", active: true, authVersion: 0
    });
    db.article.findFirst.mockResolvedValue({
      id: "article-1",
      content: '<h2>Travel guide</h2><img src="/photo.png" onerror="bad()"><script>bad()</script>',
      wordpressUrl: "javascript:bad()",
      ctaData: {
        heading: "Trip", description: "Plan a trip", buttonText: "Go",
        url: "javascript:bad()", internalLinkId: "link-1"
      },
      website: { name: "Website" },
      aiRuns: [],
      images: [],
      internalLinks: [{ internalLink: { url: "javascript:bad()" } }, { internalLink: { url: "https://example.test/trips" } }]
    });
    const { app } = await import("../app.js");
    const response = await request(app).get("/api/articles/article-1")
      .set("Authorization", "Bearer " + createAccessToken("editor-1", 0))
      .expect(200);

    expect(response.body.data.content).toBe('<h2>Travel guide</h2><img src="/photo.png" />');
    expect(response.body.data.wordpressUrl).toBeNull();
    expect(response.body.data.ctaData).toBeNull();
    expect(response.body.data.internalLinks).toEqual([{ internalLink: { url: "https://example.test/trips" } }]);
    expect(db.article.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "article-1", website: { companyId: "company-1" } }
    }));
  });
});
