// Search text for SQL LIKE. LIKE treats % and _ as wildcards, so a search for "50%" must look for the text,
// not match everything. Every list with a search box builds its pattern here.

/** Escapes the LIKE wildcards and the escape character itself. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** A pattern that finds the text anywhere: "50%" becomes "%50\%%". */
export function containsPattern(text: string): string {
  return `%${escapeLike(text)}%`;
}
