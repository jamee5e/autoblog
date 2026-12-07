import { bindLogout, requireAuth } from "./auth.js";
import { apiRequest } from "./api.js";
import { renderArticleRows } from "./table-rows.js";

const body = document.getElementById("articlesBody");
const emptyState = document.getElementById("emptyState");

const init = async () => {
  await requireAuth();
  bindLogout();
  const response = await apiRequest("/api/articles");
  renderArticleRows(body, emptyState, response.data);
};

void init();
