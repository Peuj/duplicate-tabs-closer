"use strict";

const isBlankURL = (url) => url === "about:blank" || url === "about:newtab" || url === "about:home" || url === "chrome://newtab/";

const isChromeURL = (url) => url.startsWith("chrome://") || url.startsWith("chrome-extension://") || url.startsWith("edge://") || url.startsWith("opera://") || url.startsWith("vivaldi://") || url.startsWith("brave://") || url.startsWith("view-source:chrome-search");

const isBrowserURL = (url) => url.startsWith("about:") || url.startsWith("chrome://") || url.startsWith("edge://") || url.startsWith("opera://") || url.startsWith("vivaldi://") || url.startsWith("brave://");

const _VALID_URL_RE = /^((f|ht)tps?|file):\/\//i;
const _HTTPS_RE = /^https:\/\//i;

const isValidURL = (url) => _VALID_URL_RE.test(url);

const isHttps = (url) => _HTTPS_RE.test(url);

const _matchesParam = (name, patterns) => patterns.some(p => (p.endsWith("*") ? name.startsWith(p.slice(0, -1)) : name === p));

const applyNormalizationRules = (url, rules) => {
	const uri = new URL(url);
	for (const rule of rules) {
		if (rule.type === "hostname") {
			if (rule.regex.test(uri.hostname)) {
				return url.replace(`://${uri.hostname}`, `://${rule.normalized}`);
			}
		} else if (rule.type === "url") {
			const match = rule.regex.exec(url);
			if (match && typeof match[1] === "string") return match[1];
		} else if (rule.type === "pathdepth") {
			if (rule.regex.test(uri.hostname)) {
				const segments = uri.pathname.split("/").filter(Boolean);
				if (segments.length > rule.depth) {
					return `${uri.origin}/${segments.slice(0, rule.depth).join("/")}`;
				}
			}
		} else if (rule.type === "stripparams") {
			if (rule.regex.test(url)) {
				const uri2 = new URL(url);
				[...uri2.searchParams.keys()].filter(k => _matchesParam(k, rule.params)).forEach(k => uri2.searchParams.delete(k));
				return uri2.href;
			}
		} else if (rule.type === "keepparams") {
			if (rule.regex.test(url)) {
				const uri2 = new URL(url);
				[...uri2.searchParams.keys()].filter(k => !_matchesParam(k, rule.params)).forEach(k => uri2.searchParams.delete(k));
				return uri2.href;
			}
		}
	}
	return url;
};

const getMatchingURL = (url) => {
	if (!isValidURL(url)) return url;
	let matchingURL = url;
	const normRules = options.urlRules.filter(r => r.type === "hostname" || r.type === "url" || r.type === "pathdepth" || r.type === "stripparams" || r.type === "keepparams");
	if (normRules.length > 0) {
		matchingURL = applyNormalizationRules(matchingURL, normRules);
	}
	if (options.ignoredQueryParameters.length > 0) {
		const uri = new URL(matchingURL);
		[...uri.searchParams.keys()]
			.filter(name => _matchesParam(name, options.ignoredQueryParameters))
			.forEach(name => uri.searchParams.delete(name));
		matchingURL = uri.href;
	}
	if (options.ignorePathPart) {
		if (isValidURL(matchingURL)) {
			const uri = new URL(matchingURL);
			if (uri.protocol !== "file:") matchingURL = uri.origin;
		}
	} else {
		if (options.ignoreSearchPart) {
			matchingURL = matchingURL.split("?")[0];
		}
		if (options.ignoreHashPart) {
			matchingURL = matchingURL.split("#")[0];
		}
	}
	if (options.keepTabWithHttps) {
		matchingURL = matchingURL.replace(/^http:\/\//i, "https://");
	}
	if (options.ignore3w) {
		matchingURL = matchingURL.replace(/(:\/\/)www\./i, "$1");
	}
	if (options.caseInsensitive) {
		matchingURL = matchingURL.toLowerCase();
	}
	matchingURL = matchingURL.replace(/\/$/, "");
	return matchingURL;
};

const getMatchPatternURL = (url) => {
	if (options.ignoredQueryParameters.length > 0 || options.urlRules.some(r => r.type === "hostname" || r.type === "url" || r.type === "pathdepth" || r.type === "stripparams" || r.type === "keepparams")) return null;
	let urlPattern = null;
	if (isValidURL(url)) {
		const uri = new URL(url);
		if (uri.protocol === "file:") return null;
		urlPattern = `*://${uri.hostname}`;
		if (options.ignorePathPart) {
			urlPattern += "/*";
		}
		else {
			urlPattern += uri.pathname;
			if (uri.search || uri.hash) {
				urlPattern += "*";
			}
		}
	}
	else if (isBrowserURL(url)) {
		urlPattern = `${url}*`;
	}

	return urlPattern;
};