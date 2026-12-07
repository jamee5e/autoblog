import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The browser-served module is plain JavaScript.
import { renderArticleRows, renderSystemLogRows, renderWebsiteRows } from "../public/js/table-rows.js";

class TestElement {
  children: TestElement[] = [];
  textContent = "";
  className = "";
  style = { display: "" };
  dataset: Record<string, string> = {};
  href = "";
  colSpan = 1;

  constructor(readonly tagName: string) {}

  appendChild(child: TestElement) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  set innerHTML(_html: string) { throw new Error("Table rows must never invoke the HTML parser"); }
}

const createdAt = "2026-01-01T00:00:00Z";
const markup = '<img src="x" onerror="unexpected()">';

describe("legacy table rendering", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { createElement: (tag: string) => new TestElement(tag) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("renders malicious article titles and keywords as text and encodes the preview ID", () => {
    const body = new TestElement("tbody");
    const emptyState = new TestElement("div");
    const id = "javascript:unexpected()&extra=value";
    renderArticleRows(body, emptyState, [
      { title: markup, website: "Site", primaryKeyword: "<script>unexpected()</script>", status: "READY", createdAt, id },
      { title: "A & B", website: "Site", primaryKeyword: "Nature", status: "READY", createdAt, id: "article-2" }
    ]);

    const [first, second] = body.children;
    expect(first.children[0]).toMatchObject({ textContent: markup, children: [] });
    expect(first.children[2]).toMatchObject({ textContent: "<script>unexpected()</script>", children: [] });
    const preview = new URL(first.children[6].children[0].href, "https://autoblog.test");
    expect(preview.pathname).toBe("/articles/preview");
    expect([...preview.searchParams]).toEqual([["id", id]]);
    expect(second.children[0].textContent).toBe("A & B");
    expect(second.children[6].children[0].href).toBe("/articles/preview?id=article-2");
    expect(emptyState.style.display).toBe("none");
  });

  it("renders log messages and module names as text and preserves the empty row", () => {
    const body = new TestElement("tbody");
    renderSystemLogRows(body, [{ createdAt, level: "WARN", module: "<b>wordpress</b>", message: markup }]);
    expect(body.children[0].children[2]).toMatchObject({ textContent: "<b>wordpress</b>", children: [] });
    expect(body.children[0].children[3]).toMatchObject({ textContent: markup, children: [] });
    renderSystemLogRows(body, []);
    expect(body.children[0].children[0]).toMatchObject({ textContent: "No logs found.", colSpan: 4 });
  });

  it("renders website fields as text and keeps action values separate from attributes", () => {
    const body = new TestElement("tbody");
    const id = '" onclick="unexpected()"';
    renderWebsiteRows(body, [{ id, name: markup, wordpressUrl: "https://example.test/", status: markup, createdAt }]);
    const cells = body.children[0].children;
    expect(cells[0]).toMatchObject({ textContent: markup, children: [] });
    expect(cells[2].children[0]).toMatchObject({ tagName: "span", className: "status-pill", textContent: markup });
    expect(cells[4].children.map(({ dataset }) => dataset)).toEqual([
      { action: "edit", id }, { action: "connection", id }, { action: "draft", id }
    ]);
  });
});
