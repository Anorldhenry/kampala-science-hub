/**
 * Splits a PostgreSQL script into individual executable statements while
 * preserving single-quoted strings, dollar-quoted PL/pgSQL blocks ($$...$$),
 * and stripping line comments (-- ...).
 */
export function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingleQuote = false;
  let dollarTag: string | null = null;
  let i = 0;

  while (i < sqlText.length) {
    const ch = sqlText[i];

    // Skip single-line comments when not inside a string or dollar-quoted body
    if (!inSingleQuote && !dollarTag && ch === "-" && sqlText[i + 1] === "-") {
      while (i < sqlText.length && sqlText[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Handle dollar-quoted blocks ($tag$...$tag$ or $$...$$)
    if (!inSingleQuote && ch === "$") {
      const rest = sqlText.slice(i);
      const match = rest.match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        const tag = match[0];
        if (dollarTag === null) {
          dollarTag = tag;
        } else if (dollarTag === tag) {
          dollarTag = null;
        }
        current += tag;
        i += tag.length;
        continue;
      }
    }

    // Handle single-quoted SQL literals (with '' escaping)
    if (!dollarTag && ch === "'") {
      current += ch;
      if (inSingleQuote && sqlText[i + 1] === "'") {
        current += "'";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      i += 1;
      continue;
    }

    // Split on semicolon outside quotes and dollar blocks
    if (!inSingleQuote && !dollarTag && ch === ";") {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = "";
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }

  return statements;
}
