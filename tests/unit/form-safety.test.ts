import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A <form> handled by JavaScript must not fall back to the browser's default
// GET submission: before hydration (slow network) or without JavaScript, that
// puts every field, including passwords, into the URL, browser history and
// server logs. method="post" keeps any native submission in the request body.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory()
      ? files(full)
      : full.endsWith(".tsx")
        ? [full]
        : [];
  });
}
function openingFormTags(source: string) {
  const tags: string[] = [];
  let index = source.indexOf("<form");
  while (index >= 0) {
    let depth = 0;
    let end = index;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    tags.push(source.slice(index, end + 1));
    index = source.indexOf("<form", end);
  }
  return tags;
}

describe("form submission safety", () => {
  const forms = files(path.join(process.cwd(), "src")).flatMap((file) =>
    openingFormTags(readFileSync(file, "utf8")).map((tag) => ({
      file: path.relative(process.cwd(), file),
      tag,
    })),
  );

  it("finds the application's forms", () => {
    expect(forms.length).toBeGreaterThan(30);
  });

  it("gives every JavaScript-handled form an explicit POST method", () => {
    const unsafe = forms
      .filter(({ tag }) => /onSubmit/.test(tag) && !/\baction=/.test(tag))
      .filter(({ tag }) => !/\bmethod="post"/.test(tag))
      .map(({ file }) => file);
    expect(unsafe).toEqual([]);
  });

  it("keeps GET only for search and filter forms with an explicit action", () => {
    for (const { tag, file } of forms.filter(
      ({ tag }) => !/\bmethod="post"/.test(tag),
    )) {
      expect(tag, file).toMatch(/\baction=/);
      expect(tag, file).not.toMatch(/onSubmit/);
    }
  });
});
