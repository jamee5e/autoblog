import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "../src/utils/safe-url";

describe("Vue URL bindings", () => {
  it("accepts HTTP(S) links and media URLs", () => {
    expect(safeHttpUrl("https://example.test/image.jpg")).toBe("https://example.test/image.jpg");
    expect(safeHttpUrl("http://example.test/blog?q=travel")).toBe("http://example.test/blog?q=travel");
  });

  it.each([
    "javascript:unexpected()",
    "java\tscript:unexpected()",
    "data:text/html,unexpected",
    "vbscript:unexpected",
    "//example.test",
    "file:///tmp/example"
  ])("rejects unapproved URL %s", (value) => {
    expect(safeHttpUrl(value)).toBeUndefined();
  });
});
