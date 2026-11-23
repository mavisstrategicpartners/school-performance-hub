// CSV for exports: every cell quoted, and spreadsheet formulas (=, +, -, @) in user-controlled text
// neutralised so a cell can never run as a formula when opened.

export const csvCell = (value: unknown) => {
  const text =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : typeof value === "number"
          ? String(value)
          : JSON.stringify(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** A CSV document (CRLF line endings) from a header row and data rows. */
export const toCsv = (columns: readonly string[], rows: readonly unknown[][]) =>
  [columns, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
