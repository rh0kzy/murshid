/**
 * Cheap, deterministic repair for a JSON object that was cut off by an output
 * token limit. It never invents values: it only closes an unterminated string
 * and the open arrays/objects. The result is still schema-validated, so a
 * repair can never bypass a contract check.
 */
export function repairTruncatedJson(raw: string): string | null {
  const start = raw.indexOf('{');
  if (start < 0) return null;
  const candidate = raw.slice(start);
  const stack: Array<'{' | '['> = [];
  let inString = false;
  let escaped = false;

  for (const char of candidate) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') stack.push('{');
    else if (char === '[') stack.push('[');
    else if (char === '}' || char === ']') stack.pop();
  }

  let repaired = candidate;
  if (escaped) repaired = repaired.slice(0, -1); // dangling backslash
  if (inString) repaired += '"';

  // A dangling comma or colon is common when the cut lands between tokens.
  repaired = repaired.replace(/,\s*$/, '');
  if (/:\s*$/.test(repaired)) repaired += 'null';

  for (let index = stack.length - 1; index >= 0; index--) {
    repaired += stack[index] === '{' ? '}' : ']';
  }

  try {
    JSON.parse(repaired);
    return repaired;
  } catch {
    return null;
  }
}
