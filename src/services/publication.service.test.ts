import { ArticleStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { publishArticleToWordPress, saveArticleToWordPressDraft } from "./publication.service";

const { db, wp, log } = vi.hoisted(() => ({
  db: {
    article: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn()
  },
  wp: { getPost: vi.fn(), createDraft: vi.fn(), findDraftBySlug: vi.fn(), updatePost: vi.fn(), publishPost: vi.fn() },
  log: vi.fn()
}));

vi.mock("../config/database", () => ({ prisma: db }));
vi.mock("../adapters/wordpress.adapter", () => ({ wordpressAdapter: wp }));
vi.mock("./system-log.service", () => ({ createSystemLog: log }));

const input = { articleId: "article-1", companyId: "company-1" };
const draft = { id: 101, status: "draft" };
const published = { id: 101, status: "publish", link: "https://example.com/blog/", date_gmt: "2026-01-01T00:00:00" };
const makeArticle = (wordpressPostId: string | null = "101") => ({
  id: input.articleId, websiteId: "website-1", status: ArticleStatus.READY as ArticleStatus,
  wordpressDraftPending: false, wordpressPostId, wordpressUrl: null, publishedAt: null,
  title: "A blog", slug: "a-blog", excerpt: null, content: "<p>Blog content</p>", ctaData: null, images: []
});

describe("WordPress publication recovery", () => {
  let article: ReturnType<typeof makeArticle>;
  let failPublicationWrite: boolean;
  let failDraftLinkWrite: boolean;

  beforeEach(() => {
    vi.resetAllMocks();
    article = makeArticle();
    failPublicationWrite = false;
    failDraftLinkWrite = false;
    let transactionQueue: Promise<unknown> = Promise.resolve();
    db.$transaction.mockImplementation((callback) => {
      const transaction = transactionQueue.then(() => callback(db));
      transactionQueue = transaction.catch(() => undefined);
      return transaction;
    });
    db.article.findFirst.mockImplementation(async ({ where }) =>
      where.website.companyId === input.companyId ? { ...article } : null
    );
    db.article.findUnique.mockImplementation(async () => ({ ...article }));
    db.article.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.status !== undefined && where.status !== article.status) return { count: 0 };
      if (where.wordpressDraftPending !== article.wordpressDraftPending) return { count: 0 };
      if (where.wordpressPostId === null && article.wordpressPostId !== null) return { count: 0 };
      if (data.wordpressPostId && failDraftLinkWrite) throw new Error("Database unavailable");
      Object.assign(article, data);
      return { count: 1 };
    });
    db.article.update.mockImplementation(async ({ where, data }) => {
      if (data.status === ArticleStatus.PUBLISHED) {
        expect(where.wordpressPostId).toBe(article.wordpressPostId);
        if (failPublicationWrite) throw new Error("Database unavailable");
      }
      Object.assign(article, data);
      return { ...article };
    });
    wp.getPost.mockResolvedValue(draft);
    wp.findDraftBySlug.mockResolvedValue(undefined);
    wp.publishPost.mockResolvedValue(published);
  });

  it("reconciles a published post after a database write fails, without sending another mutation", async () => {
    failPublicationWrite = true;
    await expect(publishArticleToWordPress(input)).rejects.toMatchObject({ statusCode: 409 });
    expect(article.status).toBe("PUBLISHING");
    await expect(saveArticleToWordPressDraft(input)).rejects.toMatchObject({ statusCode: 409 });

    // A later request needs only the stored state and the existing remote post ID.
    failPublicationWrite = false;
    wp.getPost.mockResolvedValue(published);
    await expect(publishArticleToWordPress(input)).resolves.toMatchObject({
      status: "PUBLISHED", wordpressPostId: "101", wordpressUrl: published.link,
      publishedAt: new Date("2026-01-01T00:00:00Z")
    });
    await expect(publishArticleToWordPress(input)).resolves.toMatchObject({ status: "PUBLISHED" });
    expect(wp.publishPost).toHaveBeenCalledTimes(1);
    expect(wp.updatePost).not.toHaveBeenCalled();
    expect(wp.createDraft).not.toHaveBeenCalled();
  });

  it("keeps an uncertain timeout in PUBLISHING while the existing post still appears to be a draft", async () => {
    wp.publishPost.mockRejectedValue(new Error("Network timeout"));
    await expect(publishArticleToWordPress(input)).rejects.toThrow("publication is unconfirmed");
    await expect(publishArticleToWordPress(input)).rejects.toThrow("publication is unconfirmed");
    expect(article.status).toBe("PUBLISHING");
    expect(wp.publishPost).toHaveBeenCalledTimes(1);

    wp.getPost.mockResolvedValue(published);
    await expect(publishArticleToWordPress(input)).resolves.toMatchObject({ status: "PUBLISHED" });
    expect(wp.publishPost).toHaveBeenCalledTimes(1);
  });

  it("allows only the request that reserved publication to send a publish mutation", async () => {
    const results = await Promise.allSettled([publishArticleToWordPress(input), publishArticleToWordPress(input)]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    expect(wp.publishPost).toHaveBeenCalledExactlyOnceWith("website-1", "101", expect.objectContaining({ slug: "a-blog" }));
    expect(article.status).toBe("PUBLISHED");
  });

  it("handles a legacy READY row targeting a live post without allowing a draft write", async () => {
    wp.getPost.mockResolvedValue(published);
    await expect(saveArticleToWordPressDraft(input)).rejects.toMatchObject({ statusCode: 409 });
    await expect(publishArticleToWordPress(input)).resolves.toMatchObject({ status: "PUBLISHED" });
    expect(wp.updatePost).not.toHaveBeenCalled();
    expect(wp.publishPost).not.toHaveBeenCalled();
  });

  it("retains PUBLISHED if the system log cannot be written", async () => {
    log.mockRejectedValue(new Error("Log write failed"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(publishArticleToWordPress(input)).resolves.toMatchObject({ status: "PUBLISHED" });
      expect(article.status).toBe("PUBLISHED");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("attaches a remote draft after a failed database write without creating another draft", async () => {
    article = makeArticle(null);
    failDraftLinkWrite = true;
    wp.createDraft.mockResolvedValue({ wordpressPostId: 101, status: "draft" });
    await expect(saveArticleToWordPressDraft(input)).rejects.toThrow("draft creation is unconfirmed");
    expect(article.wordpressDraftPending).toBe(true);

    failDraftLinkWrite = false;
    wp.findDraftBySlug.mockResolvedValue(draft);
    await expect(saveArticleToWordPressDraft(input)).resolves.toMatchObject({ wordpressPostId: "101" });
    expect(wp.createDraft).toHaveBeenCalledExactlyOnceWith("website-1", expect.objectContaining({ slug: "autoblog-draft-article-1" }));
    expect(wp.findDraftBySlug).toHaveBeenCalledWith("website-1", "autoblog-draft-article-1");
    expect(article.wordpressDraftPending).toBe(false);
  });

  it("does not create a second draft after a timeout or when a lookup returns no matches", async () => {
    article = makeArticle(null);
    wp.createDraft.mockRejectedValue(new Error("Network timeout"));
    await expect(saveArticleToWordPressDraft(input)).rejects.toThrow("draft creation is unconfirmed");
    await expect(saveArticleToWordPressDraft(input)).rejects.toThrow("draft creation is unconfirmed");
    expect(wp.createDraft).toHaveBeenCalledTimes(1);
    expect(article.wordpressDraftPending).toBe(true);
  });

  it("serializes concurrent draft creation attempts for the same article", async () => {
    article = makeArticle(null);
    wp.createDraft.mockResolvedValue({ wordpressPostId: 101, status: "draft" });
    await Promise.allSettled([saveArticleToWordPressDraft(input), saveArticleToWordPressDraft(input)]);
    expect(wp.createDraft).toHaveBeenCalledTimes(1);
    expect(article.wordpressPostId).toBe("101");
  });

  it("rejects a different company before making a remote request", async () => {
    await expect(publishArticleToWordPress({ ...input, companyId: "other-company" })).rejects.toMatchObject({ statusCode: 404 });
    expect(wp.getPost).not.toHaveBeenCalled();
    expect(wp.publishPost).not.toHaveBeenCalled();
  });
});
