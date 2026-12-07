const REDACTED = "[REDACTED]";
const SECRET_KEY_PATTERN =
  /password|passwd|passphrase|pwd|authorization|authheader|apikey|token|secret|cookie|credential|privatekey/i;
const DATABASE_KEY_PATTERN =
  /(?:database|db|postgres(?:ql)?|pg|mysql|redis)(?:user|pass|pwd|host|port|name|url|uri|dsn|connection)|connectionstring|^(?:directurl|dsn|username)$/i;
const DATABASE_CONTAINER_PATTERN = /^(?:database|db|postgres(?:ql)?|mysql|redis)(?:config|options)?$/i;

const normalizeKey = (key: string): string => key.replace(/[\s_.-]/g, "");
const isSensitiveKey = (key: string): boolean =>
  SECRET_KEY_PATTERN.test(normalizeKey(key)) || DATABASE_KEY_PATTERN.test(normalizeKey(key));

// Match both quoted JSON values and credentials in headers, URLs and error text.
const KEY_PATTERN = /(?<![\w-])["']?([\w-]+(?:[ .][\w-]+){0,3})["']?[ \t]*[:=][ \t]*/g;
const VALUE_PATTERN =
  /^(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[REDACTED\]|[^\s&;,}\]"']+)/;

const redactAssignments = (text: string): string => {
  let redacted = "";
  let offset = 0;
  for (const match of text.matchAll(KEY_PATTERN)) {
    if (match.index < offset || !(isSensitiveKey(match[1]) || /\buser id$/i.test(match[1]))) continue;

    const start = match.index + match[0].length;
    const remainder = text.slice(start);
    const authorization = /authorization|authheader/i.test(normalizeKey(match[1]));
    const pattern = authorization && !/^["']/.test(remainder) ? /^[^\r\n]+/ : VALUE_PATTERN;
    const value = pattern.exec(remainder)?.[0];
    if (!value) continue;

    const quote = /^["']/.test(value) ? value[0] : "";
    redacted += text.slice(offset, start) + quote + REDACTED + quote;
    offset = start + value.length;
  }
  return redacted + text.slice(offset);
};

export const redactLogText = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return JSON.stringify(sanitizeMetadata(parsed));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }

  return redactAssignments(value)
    .replace(/\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|mssql|sqlserver|cockroachdb):\/\/[^\s"'<>\\]+/gi, REDACTED)
    .replace(/\b([a-z][a-z\d+.-]*:\/\/)[^\s/"'<>\\]+@/gi, "$1" + REDACTED + "@")
    .replace(/\b(Bearer|Basic)\s+[a-z\d._~+/-]+=*/gi, "$1 " + REDACTED)
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, REDACTED)
    .replace(/\$2[abxy]?\$\d{2}\$[./A-Za-z0-9]{53}|\$argon2(?:id|i|d)\$[^\s"',;<>\\]+/g, REDACTED)
    .replace(/\b(?:AIza[\w-]{35}|gh[pousr]_[a-z\d]{20,}|github_pat_[\w]{20,}|(?:sk|rk)-(?:[a-z]+-)?[\w-]{20,}|(?:sk|rk)_(?:live|test)_[a-z\d]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[\w-]{10,})\b/gi, REDACTED);
};

export const sanitizeMetadata = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        redactLogText(key),
        isSensitiveKey(key) || DATABASE_CONTAINER_PATTERN.test(normalizeKey(key))
          ? REDACTED
          : sanitizeMetadata(nestedValue)
      ])
    );
  }

  return typeof value === "string" ? redactLogText(value) : value;
};
