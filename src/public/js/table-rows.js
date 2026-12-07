const appendTextCell = (row, text) => {
  const cell = document.createElement("td");
  cell.textContent = String(text ?? "");
  row.appendChild(cell);
  return cell;
};

const appendEmptyRow = (body, colspan, message) => {
  const row = document.createElement("tr");
  appendTextCell(row, message).colSpan = colspan;
  body.appendChild(row);
};

export const renderArticleRows = (body, emptyState, articles) => {
  body.replaceChildren();
  emptyState.style.display = articles.length === 0 ? "block" : "none";

  for (const article of articles) {
    const row = document.createElement("tr");
    appendTextCell(row, article.title || "(Untitled)");
    appendTextCell(row, article.website);
    appendTextCell(row, article.primaryKeyword);
    appendTextCell(row, article.seoScore ?? "-");
    appendTextCell(row, article.status);
    appendTextCell(row, new Date(article.createdAt).toLocaleString());
    const preview = document.createElement("a");
    // The path is fixed. The ID can only become a query value.
    preview.href = "/articles/preview?" + new URLSearchParams({ id: article.id });
    preview.textContent = "Preview";
    appendTextCell(row, "").appendChild(preview);
    body.appendChild(row);
  }
};

export const renderSystemLogRows = (body, logs) => {
  body.replaceChildren();
  if (logs.length === 0) appendEmptyRow(body, 4, "No logs found.");

  for (const log of logs) {
    const row = document.createElement("tr");
    appendTextCell(row, new Date(log.createdAt).toLocaleString());
    appendTextCell(row, log.level);
    appendTextCell(row, log.module);
    appendTextCell(row, log.message);
    body.appendChild(row);
  }
};

export const renderWebsiteRows = (body, websites) => {
  body.replaceChildren();
  if (websites.length === 0) appendEmptyRow(body, 6, "No websites yet.");

  for (const website of websites) {
    const row = document.createElement("tr");
    appendTextCell(row, website.name);
    appendTextCell(row, website.wordpressUrl);
    const status = document.createElement("span");
    status.className = "status-pill";
    status.textContent = String(website.status ?? "");
    appendTextCell(row, "").appendChild(status);
    appendTextCell(row, new Date(website.createdAt).toLocaleString());

    const actions = appendTextCell(row, "");
    actions.className = "actions";
    for (const [action, label] of [["edit", "Edit"], ["connection", "Test Connection"], ["draft", "Create Test Draft"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.dataset.id = website.id;
      if (action === "edit") button.className = "secondary";
      button.textContent = label;
      actions.appendChild(button);
    }
    body.appendChild(row);
  }
};
