import { describe, expect, it } from "vitest";
import { sanitizeArticleHtml } from "./sanitize-article-html";

describe("article HTML sanitizer", () => {
  it("removes active HTML, dangerous styles, URL schemes and event handlers", () => {
    const content = [
      '<script>never-render-this</script><svg><script>bad</script></svg>',
      '<iframe src="https://example.test/"></iframe><form><input autofocus></form>',
      '<h2 onclick="bad()">A safe heading</h2>',
      '<a href="jav&#x61;script:bad()">link</a><a href="java&#9;script:bad()">another</a>',
      '<img src="data:image/svg+xml,bad" onerror="bad()">',
      '<img src="//example.test/not-allowed.png">',
      '<div style="background:url(https://example.test/pixel);color:#fff">safe style</div>'
    ].join("");
    const sanitized = sanitizeArticleHtml(content);
    expect(sanitized).toContain("<h2>A safe heading</h2>");
    expect(sanitized).toContain("<a>link</a><a>another</a>");
    expect(sanitized).toContain('style="color:#fff"');
    expect(sanitized).not.toMatch(/script|iframe|<form|<input|onclick|onerror|data:|url\(|example\.test|never-render/);
  });

  it("keeps blog headings, text formatting, images, tables and safe links", () => {
    const content = [
      "<h2>Itinerary</h2><p><strong>Day 1</strong> and <em>Day 2</em></p>",
      '<figure><img src="https://example.test/photo.jpg" alt="Beach" width="640" loading="lazy"><figcaption>Beach</figcaption></figure>',
      '<table><caption>Times</caption><thead><tr><th scope="col">Time</th></tr></thead><tbody><tr><td>10:00</td></tr></tbody></table>',
      '<a href="/trips" target="_blank">Trips</a><a href="#details">Details</a>'
    ].join("");
    const sanitized = sanitizeArticleHtml(content);
    expect(sanitized).toContain("<h2>Itinerary</h2><p><strong>Day 1</strong> and <em>Day 2</em></p>");
    expect(sanitized).toContain('<figure><img src="https://example.test/photo.jpg" alt="Beach" width="640" loading="lazy" />');
    expect(sanitized).toContain('<table><caption>Times</caption><thead><tr><th scope="col">Time</th>');
    expect(sanitized).toContain('<a href="/trips" target="_blank" rel="noopener noreferrer">Trips</a>');
    expect(sanitized).toContain('<a href="#details">Details</a>');
  });
});
