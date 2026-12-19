import { describe, expect, it } from "vitest";
import { CsvParseError, detectCsvDelimiter, formatCsv, parseCsv, parseCsvRows } from "./csv";

describe("csv", () => {
  it("parses simple comma-separated rows", () => {
    const table = parseCsv("id,name\n1,Atalanta\n2,Bologna\n");
    expect(table.header).toEqual(["id", "name"]);
    expect(table.rows).toEqual([
      ["1", "Atalanta"],
      ["2", "Bologna"],
    ]);
    expect(table.delimiter).toBe(",");
  });

  it("handles quoted fields, escaped quotes, delimiters and newlines", () => {
    const text =
      'id,name,note\r\n1,"Bologna, FC","He said ""ciao"""\r\n2,"Line one\nLine two",plain\r\n';
    const table = parseCsv(text);
    expect(table.header).toEqual(["id", "name", "note"]);
    expect(table.rows).toEqual([
      ["1", "Bologna, FC", 'He said "ciao"'],
      ["2", "Line one\nLine two", "plain"],
    ]);
  });

  it("removes a UTF-8 BOM and blank lines", () => {
    const table = parseCsv("\ufeffid,name\n\n1,Inter\n\n");
    expect(table.header).toEqual(["id", "name"]);
    expect(table.rows).toEqual([["1", "Inter"]]);
  });

  it("detects semicolon and tab delimiters", () => {
    expect(detectCsvDelimiter("id;name;club\n1;Mario;Inter")).toBe(";");
    expect(detectCsvDelimiter("id\tname\tclub\n1\tMario\tInter")).toBe("\t");
    const semicolon = parseCsv("id;name\n1;Mario\n");
    expect(semicolon.delimiter).toBe(";");
    expect(semicolon.rows).toEqual([["1", "Mario"]]);
    const tab = parseCsv("id\tname\n1\tMario\n");
    expect(tab.delimiter).toBe("\t");
    expect(tab.rows).toEqual([["1", "Mario"]]);
  });

  it("supports an explicit delimiter override", () => {
    const table = parseCsv("id|name\n1|Mario\n", { delimiter: "|" });
    expect(table.header).toEqual(["id", "name"]);
    expect(table.rows).toEqual([["1", "Mario"]]);
  });

  it("parses final row without trailing newline", () => {
    const rows = parseCsvRows("a,b\n1,2", ",");
    expect(rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("throws on an unclosed quoted field with the starting line", () => {
    expect(() => parseCsv('id,name\n1,"Mario\n2,Luca\n')).toThrow(CsvParseError);
    try {
      parseCsv('id,name\n1,"Mario\n2,Luca\n');
    } catch (error) {
      expect(error).toBeInstanceOf(CsvParseError);
      expect((error as CsvParseError).line).toBe(2);
      expect((error as CsvParseError).message).toContain("line 2");
    }
  });

  it("throws on empty input", () => {
    expect(() => parseCsv("")).toThrow(CsvParseError);
    expect(() => parseCsv("\n\n")).toThrow(CsvParseError);
  });

  it("formats fields with quotes and round-trips", () => {
    const rows = [
      ["id", "name", "note"],
      ["1", "Bologna, FC", 'He said "ciao"'],
      ["2", "Line one\nLine two", "plain"],
    ];
    const formatted = formatCsv(rows);
    expect(formatted).toContain('"Bologna, FC"');
    expect(formatted).toContain('"He said ""ciao"""');
    const parsed = parseCsv(formatted);
    expect(parsed.header).toEqual(rows[0]);
    expect(parsed.rows).toEqual(rows.slice(1));
  });
});
