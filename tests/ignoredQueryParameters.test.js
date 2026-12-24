"use strict";

/* global __dirname, require */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const rootDir = path.resolve(__dirname, "..");
const optionsSource = fs.readFileSync(path.join(rootDir, "options.js"), "utf8");
const urlUtilsSource = fs.readFileSync(path.join(rootDir, "urlUtils.js"), "utf8");

const createStoredOptions = (defaults, ignoredQueryParameters) => Object.fromEntries(
    Object.entries(defaults).map(([key, option]) => [key, { value: option.value }]).concat([
        ["ignoredQueryParameters", { value: ignoredQueryParameters }]
    ])
);

const loadUrlMatchers = (ignoredQueryParameters) => {
    const context = {
        URL,
        parsePatternRules: () => [],
        parseUrlRules: () => [],
        whiteListToPattern: () => []
    };
    vm.createContext(context);
    vm.runInContext(`${optionsSource}\nthis.defaultOptionsForTest = defaultOptions; this.optionsForTest = options; this.setOptionsForTest = setOptions;`, context);
    context.setOptionsForTest(createStoredOptions(context.defaultOptionsForTest, ignoredQueryParameters));
    vm.runInContext(`${urlUtilsSource}\nthis.getMatchingURLForTest = getMatchingURL; this.getMatchPatternURLForTest = getMatchPatternURL;`, context);
    return context;
};

test("parses comma- and space-separated ignored query parameter names", () => {
    const context = loadUrlMatchers(" t, utm_*\n ref ");

    assert.deepEqual(Array.from(context.optionsForTest.ignoredQueryParameters), ["t", "utm_*", "ref"]);
});

test("treats YouTube URLs that only differ by t as duplicates", () => {
    const context = loadUrlMatchers("t");

    assert.equal(
        context.getMatchingURLForTest("https://www.youtube.com/watch?v=video-id"),
        context.getMatchingURLForTest("https://www.youtube.com/watch?v=video-id&t=42s"),
        context.getMatchingURLForTest("https://www.youtube.com/watch?v=video-id&t=1m2s")
    );
});

test("removes wildcard parameter matches without removing other parameters", () => {
    const context = loadUrlMatchers("t, utm_*");

    assert.equal(
        context.getMatchingURLForTest("https://example.com/watch?v=video-id&t=42s&utm_source=newsletter&list=playlist-id"),
        "https://example.com/watch?v=video-id&list=playlist-id"
    );
});

test("does not ignore parameters unless they are configured", () => {
    const context = loadUrlMatchers("");

    assert.equal(
        context.getMatchingURLForTest("https://www.youtube.com/watch?v=video-id&t=42s"),
        "https://www.youtube.com/watch?v=video-id&t=42s"
    );
    assert.equal(context.getMatchPatternURLForTest("https://www.youtube.com/watch?v=video-id&t=42s"), "*://www.youtube.com/watch*");
});

test("uses an unrestricted tab query when query parameter normalization is enabled", () => {
    const context = loadUrlMatchers("t");

    assert.equal(context.getMatchPatternURLForTest("https://www.youtube.com/watch?v=video-id&t=42s"), null);
});