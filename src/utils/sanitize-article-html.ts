import sanitizeHtml from "sanitize-html";

const length = /^-?(?:0|\d+(?:\.\d+)?(?:px|rem|em|%))$/;
const spacing = /^-?(?:0|\d+(?:\.\d+)?(?:px|rem|em|%))(?:\s+-?(?:0|\d+(?:\.\d+)?(?:px|rem|em|%))){0,3}$/;
const color = /^(?:#[a-f\d]{3,8}|[a-z]+)$/i;

const options: sanitizeHtml.IOptions = {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "figure", "figcaption", "caption", "col", "colgroup", "del", "ins", "mark"],
  allowedAttributes: {
    "*": ["class", "id", "style", "title", "lang", "dir"],
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height", "loading", "decoding"],
    ol: ["start", "reversed"],
    li: ["value"],
    td: ["colspan", "rowspan", "headers"],
    th: ["colspan", "rowspan", "headers", "scope"],
    col: ["span"],
    colgroup: ["span"]
  },
  allowedSchemes: ["http", "https"],
  allowedSchemesByTag: { a: ["http", "https", "mailto", "tel"] },
  allowProtocolRelative: false,
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "template", "iframe", "svg", "math"],
  allowedStyles: {
    "*": {
      "background": [color],
      "background-color": [color],
      "color": [color],
      "border": [/^\d+px\s+(?:solid|dashed|dotted)\s+(?:#[a-f\d]{3,8}|[a-z]+)$/i],
      "border-radius": [length],
      "display": [/^(?:block|inline|inline-block)$/],
      "font-size": [length],
      "font-weight": [/^(?:normal|bold|[1-9]00)$/],
      "height": [length, /^auto$/],
      "line-height": [length, /^\d+(?:\.\d+)?$/],
      "margin": [spacing],
      "margin-top": [length],
      "max-width": [length],
      "padding": [spacing],
      "text-align": [/^(?:left|right|center|justify|start|end)$/],
      "text-decoration": [/^(?:none|underline|line-through)$/],
      "width": [length]
    }
  },
  transformTags: {
    a: (tagName, attribs) => {
      const { target, ...attributes } = attribs;
      return {
        tagName,
        attribs: target === "_blank"
          ? { ...attributes, target, rel: "noopener noreferrer" }
          : attributes
      };
    }
  }
};

export const sanitizeArticleHtml = (content: string): string => sanitizeHtml(content, options);

export const safeArticleHttpUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};
