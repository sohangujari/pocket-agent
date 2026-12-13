import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../src/components/markdown";

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe("Markdown", () => {
  it("renders a pipe table with a header row", () => {
    const out = html("Intro\n\n| App | Price |\n|---|---|\n| Bear | $3 |\n\nDone");
    expect(out).toContain("<th>App</th>");
    expect(out).toContain("<td>$3</td>");
    expect(out).not.toContain("|---|");
  });

  it("only links http(s) and mailto", () => {
    expect(html("[ok](https://example.com)")).toContain('href="https://example.com"');
    expect(html("[bad](javascript:alert(1))")).not.toContain("<a");
  });
});
