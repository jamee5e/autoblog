import { ArticleStatus } from "@prisma/client";
import { HttpError } from "../errors/http.error";

const protectedStatuses = [ArticleStatus.PUBLISHING, ArticleStatus.PUBLISHED];

export const assertArticleContentEditable = (article: {
  status: ArticleStatus;
  wordpressDraftPending: boolean;
}): void => {
  if (article.wordpressDraftPending || protectedStatuses.some((status) => status === article.status)) {
    throw new HttpError(409, "Article content cannot change during a WordPress operation or after publication");
  }
};

export const editableArticleWhere = (id: string) => ({
  id,
  status: { notIn: protectedStatuses },
  wordpressDraftPending: false
});
