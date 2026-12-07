import {
  ArticleImageRole,
  ArticleStatus,
  Prisma,
  SystemLogLevel
} from "@prisma/client";
import { wordpressAdapter, WordPressPost } from "../adapters/wordpress.adapter";
import { prisma } from "../config/database";
import { HttpError } from "../errors/http.error";
import { createSystemLog } from "./system-log.service";
import { appendArticleCta } from "./article-cta.service";
import { safeArticleHttpUrl } from "../utils/sanitize-article-html";
import {
  getFeaturedWordPressMediaId,
  insertInlineImagesIntoContent
} from "./image-asset.service";

const getArticleForPublication = async (companyId: string, articleId: string, db: Prisma.TransactionClient = prisma) => {
  const article = await db.article.findFirst({
    where: {
      id: articleId,
      website: {
        companyId
      }
    },
    include: {
      website: true,
      images: {
        include: {
          imageAsset: true
        },
        orderBy: [
          { role: "asc" },
          { sortOrder: "asc" }
        ]
      }
    }
  });

  if (!article) {
    throw new HttpError(404, "Article not found");
  }

  if (!article.title || !article.content) {
    throw new HttpError(409, "Article content is incomplete");
  }

  return article;
};

const toWordPressArticleInput = (article: {
  title: string | null;
  content: string | null;
  excerpt: string | null;
  slug: string | null;
  ctaData: unknown;
  images: Array<{
    role: ArticleImageRole;
    sortOrder: number;
    altText: string | null;
    imageAsset: {
      wordpressMediaId: number;
      sourceUrl: string;
      title: string;
      width: number | null;
      height: number | null;
    };
  }>;
}) => {
  if (!article.title || !article.content) {
    throw new HttpError(409, "Article content is incomplete");
  }

  const contentWithImages = insertInlineImagesIntoContent(
    article.content,
    article.images
  );

  return {
    title: article.title,
    content: appendArticleCta(contentWithImages, article.ctaData),
    excerpt: article.excerpt ?? undefined,
    slug: article.slug || article.title,
    featuredMediaId: getFeaturedWordPressMediaId(article.images) ?? 0
  };
};

const withReadyArticle = async <T>(
  companyId: string,
  articleId: string,
  operation: (tx: Prisma.TransactionClient, article: PublicationArticle) => Promise<T>
): Promise<T> => prisma.$transaction(async (tx) => {
  // Lock the row before checking or changing the remote draft. Publishing uses the
  // same lock, so an editor cannot overwrite a draft while AutoBlog publishes it.
  const locked = await tx.article.updateMany({
    where: { id: articleId, website: { companyId }, status: ArticleStatus.READY, wordpressDraftPending: false },
    data: { status: ArticleStatus.READY }
  });
  if (locked.count !== 1) {
    throw new HttpError(409, "Article is no longer ready or a WordPress operation is in progress. Reload and retry.");
  }
  return operation(tx, await getArticleForPublication(companyId, articleId, tx));
}, { timeout: 20_000 });

const readRemotePost = async (article: PublicationArticle, postId: string) => {
  try {
    return await wordpressAdapter.getPost(article.websiteId, postId);
  } catch {
    throw new HttpError(502, "Unable to verify the WordPress post. No new publish or draft update was sent.");
  }
};

const logPublication = async (articleId: string, message: string): Promise<void> => {
  try {
    await createSystemLog({
      module: "wordpress-publish",
      level: SystemLogLevel.INFO,
      message,
      metadata: { articleId }
    });
  } catch {
    console.error("Unable to write WordPress publication system log");
  }
};

type PublicationArticle = Awaited<ReturnType<typeof getArticleForPublication>>;
type PublicationInput = { companyId: string; articleId: string };
const draftSlug = (articleId: string) => "autoblog-draft-" + articleId.toLowerCase();

const draftPendingError = () => new HttpError(
  409,
  "WordPress draft creation is unconfirmed. Retry Save WordPress Draft to look up the existing draft. No second draft will be created."
);

const attachDraft = async (article: PublicationArticle, remote: WordPressPost) => {
  const postId = String(remote.id);
  const wordpressUrl = safeArticleHttpUrl(remote.link);
  const attached = await prisma.article.updateMany({
    where: { id: article.id, wordpressPostId: null, wordpressDraftPending: true },
    data: { wordpressPostId: postId, wordpressUrl, wordpressDraftPending: false }
  });
  if (attached.count !== 1) {
    const current = await prisma.article.findUnique({ where: { id: article.id } });
    if (current?.wordpressPostId !== postId) throw draftPendingError();
  }
  return { articleId: article.id, wordpressPostId: postId, wordpressUrl, status: "draft", action: "created" };
};

const recoverDraft = async (article: PublicationArticle) => {
  const remote = await wordpressAdapter.findDraftBySlug(article.websiteId, draftSlug(article.id))
    .catch(() => { throw draftPendingError(); });
  if (!remote) throw draftPendingError();
  const result = await attachDraft(article, remote).catch(() => { throw draftPendingError(); });
  await logPublication(article.id, "WordPress draft recovered");
  return result;
};

export const saveArticleToWordPressDraft = async ({ companyId, articleId }: PublicationInput) => {
  const current = await getArticleForPublication(companyId, articleId);
  if (current.status !== ArticleStatus.READY) {
    throw new HttpError(409, "Article must be READY before saving a WordPress draft");
  }
  if (current.wordpressDraftPending) return recoverDraft(current);

  const operation = await withReadyArticle(companyId, articleId, async (tx, article) => {
    if (article.wordpressPostId) {
      const remote = await readRemotePost(article, article.wordpressPostId);
      if (remote.status !== "draft" && remote.status !== "pending") {
        throw new HttpError(409, "The existing WordPress post is no longer a draft. An Admin can reconcile a published post.");
      }
      await wordpressAdapter.updatePost(article.websiteId, article.wordpressPostId, toWordPressArticleInput(article));
      return {
        kind: "updated" as const,
        result: {
          articleId, wordpressPostId: article.wordpressPostId,
          wordpressUrl: safeArticleHttpUrl(remote.link) ?? safeArticleHttpUrl(article.wordpressUrl),
          status: remote.status, action: "updated"
        }
      };
    }
    const payload = toWordPressArticleInput(article);
    await tx.article.update({ where: { id: articleId }, data: { wordpressDraftPending: true } });
    return { kind: "create" as const, article, payload };
  });

  if (operation.kind === "updated") {
    await logPublication(articleId, "WordPress draft updated");
    return operation.result;
  }

  let result;
  try {
    // Only the request that durably reserved creation can send a POST to /posts.
    const draft = await wordpressAdapter.createDraft(operation.article.websiteId, {
      ...operation.payload,
      slug: draftSlug(articleId)
    });
    if (draft.status !== "draft") throw draftPendingError();
    result = await attachDraft(operation.article, { id: draft.wordpressPostId, status: draft.status, link: draft.wordpressUrl });
  } catch {
    throw draftPendingError();
  }
  await logPublication(articleId, "WordPress draft created");
  return result;
};

const publicationResult = (article: {
  id: string;
  status: ArticleStatus;
  wordpressPostId: string | null;
  wordpressUrl: string | null;
  publishedAt: Date | null;
}) => ({
  articleId: article.id,
  status: article.status,
  wordpressPostId: article.wordpressPostId,
  wordpressUrl: safeArticleHttpUrl(article.wordpressUrl),
  publishedAt: article.publishedAt
});

const publishPendingError = () => new HttpError(
  409,
  "WordPress publication is unconfirmed. Check the existing post in WordPress, then use Reconcile WordPress Status. No second publish was sent."
);

const finalizePublication = async (
  db: Prisma.TransactionClient,
  article: PublicationArticle,
  remote: WordPressPost
) => {
  if (remote.status !== "publish") throw publishPendingError();
  const remoteDate = remote.date_gmt ? new Date(remote.date_gmt.endsWith("Z") ? remote.date_gmt : remote.date_gmt + "Z") : null;
  return publicationResult(await db.article.update({
    where: {
      id: article.id,
      wordpressPostId: String(remote.id),
      status: { in: [ArticleStatus.READY, ArticleStatus.PUBLISHING, ArticleStatus.PUBLISHED] }
    },
    data: {
      status: ArticleStatus.PUBLISHED,
      wordpressUrl: safeArticleHttpUrl(remote.link) ?? safeArticleHttpUrl(article.wordpressUrl),
      publishedAt: remoteDate && Number.isFinite(remoteDate.getTime())
        ? remoteDate
        : article.publishedAt ?? new Date()
    }
  }));
};

export const publishArticleToWordPress = async ({ companyId, articleId }: PublicationInput) => {
  const current = await getArticleForPublication(companyId, articleId);
  if (current.status === ArticleStatus.PUBLISHED) return publicationResult(current);
  if (!current.wordpressPostId) {
    throw new HttpError(409, "Create or recover a WordPress draft before publishing");
  }

  if (current.status === ArticleStatus.PUBLISHING) {
    const remote = await readRemotePost(current, current.wordpressPostId).catch(() => { throw publishPendingError(); });
    if (remote.status !== "publish") throw publishPendingError();
    const result = await finalizePublication(prisma, current, remote).catch(() => { throw publishPendingError(); });
    await logPublication(articleId, "WordPress publication reconciled");
    return result;
  }

  const operation = await withReadyArticle(companyId, articleId, async (tx, article) => {
    const postId = article.wordpressPostId;
    if (!postId) throw new HttpError(409, "Create a WordPress draft before publishing");
    const remote = await readRemotePost(article, postId);
    if (remote.status === "publish") {
      return { kind: "reconciled" as const, result: await finalizePublication(tx, article, remote) };
    }
    if (remote.status !== "draft" && remote.status !== "pending") {
      throw new HttpError(409, "The existing WordPress post is not a publishable draft");
    }
    const payload = toWordPressArticleInput(article);
    await tx.article.update({ where: { id: articleId }, data: { status: ArticleStatus.PUBLISHING } });
    return { kind: "publish" as const, article, postId, payload };
  });

  if (operation.kind === "reconciled") {
    await logPublication(articleId, "WordPress publication reconciled");
    return operation.result;
  }

  let result;
  try {
    // Persist PUBLISHING first. After a timeout or crash, later requests only read
    // this same post and reconcile it. They never create or republish a post.
    const remote = await wordpressAdapter.publishPost(operation.article.websiteId, operation.postId, operation.payload);
    result = await finalizePublication(prisma, operation.article, remote);
  } catch {
    throw publishPendingError();
  }
  await logPublication(articleId, "Article published to WordPress");
  return result;
};
