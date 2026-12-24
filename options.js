"use strict";

const defaultOptions = {
    shrunkMode: {
        value: false
    },
    onDuplicateTabDetected: {
        value: "N"
    },
    openPopupOnDuplicateDetected: {
        value: false
    },
    onRemainingTab: {
        value: "A"
    },
    keepTabBasedOnAge: {
        value: "O"
    },
    keepTabWithHttps: {
        value: true
    },
    keepPinnedTab: {
        value: true
    },
    keepActiveTab: {
        value: true
    },
    scope: {
        value: "C"
    },
    prioritizeActiveWindow: {
        value: true
    },
    ignoreHashPart: {
        value: false
    },
    ignoreSearchPart: {
        value: false
    },
    ignoredQueryParameters: {
        value: ""
    },
    ignorePathPart: {
        value: false
    },
    ignore3w: {
        value: false
    },
    caseInsensitive: {
        value: false
    },
    titleMatchMode: {
        value: "N"
    },
    titleSimilarityThreshold: {
        value: 100
    },
    urlRules: {
        value: "[]"
    },
    titleRegexRules: {
        value: ""
    },
    caseInsensitive_popup: {
        value: false
    },
    ignore3w_popup: {
        value: false
    },
    ignoreHashPart_popup: {
        value: false
    },
    ignoreSearchPart_popup: {
        value: false
    },
    ignoredQueryParameters_popup: {
        value: false
    },
    ignorePathPart_popup: {
        value: true
    },
    titleMatchMode_popup: {
        value: true
    },
    titleSimilarityThreshold_popup: {
        value: true
    },
    onDuplicateTabDetectedPinned: {
        value: true
    },
    tabPriorityPinned: {
        value: true
    },
    matchingRulesPinned: {
        value: true
    },
    scopePinned: {
        value: true
    },
    whiteList: {
        value: ""
    },
    badgeColorDuplicateTabs: {
        value: "#f22121"
    },
    badgeColorNoDuplicateTabs: {
        value: "#1e90ff"
    },
    showBadgeIfNoDuplicateTabs: {
        value: true
    },
    closePopup: {
        value: false
    },
    hideWhitelistedTabs: {
        value: false
    },
    skipBlankTabs: {
        value: false
    },
    popupTwoColumns: {
        value: "2"
    },
    popupGroupedView: {
        value: false
    },
    popupShowOptions: {
        value: true
    },
    environment: {
        value: "firefox"
    },
    theme: {
        value: "light"
    }
};

const setupDefaultOptions = () => {
    const environment = getEnvironment();
    const options = Object.assign({}, defaultOptions);
    options.environment.value = environment;
    return options;
};

const getEnvironment = () => (navigator.userAgent.includes("Firefox") ? "firefox" : "chrome");

const getNotInReferenceKeys = (referenceKeys, keys) => {
    const setKeys = new Set(keys);
    return Array.from(referenceKeys).filter(key => !setKeys.has(key));
};

const initializeOptions = async () => {
    const options = await getStoredOptions();
    let storedOptions = options.storedOptions;
    if (Object.keys(storedOptions).length === 0) {
        const initialOptions = setupDefaultOptions();
        storedOptions = await saveStoredOptions(initialOptions);
    } else {
        if (storedOptions.urlRegexRules && !storedOptions.urlRules) {
            const oldRules = parsePatternRules(storedOptions.urlRegexRules.value || "");
            storedOptions.urlRules = { value: JSON.stringify(oldRules.map(r => ({ type: "group", pattern: r.source }))) };
        }
        const storedKeys = Object.keys(storedOptions).sort();
        const defaultKeys = Object.keys(defaultOptions).sort();
        if (storedKeys.length !== defaultKeys.length || storedKeys.some((k, i) => k !== defaultKeys[i])) {
            const obsoleteKeys = getNotInReferenceKeys(storedKeys, defaultKeys);
            if (obsoleteKeys.length > 0) {
                obsoleteKeys.forEach(key => delete storedOptions[key]);
                await removeStoredOptions(obsoleteKeys);
            }
            const missingKeys = getNotInReferenceKeys(defaultKeys, storedKeys);
            missingKeys.forEach(key => (storedOptions[key] = { value: defaultOptions[key].value }));
            const environment = getEnvironment();
            storedOptions.environment.value = environment;
            storedOptions = await saveStoredOptions(storedOptions);
        }
    }
    setOptions(storedOptions);
    setEnvironment(storedOptions);
};

let _savingLocally = false;

const setStoredOption = async (name, value, refresh) => {
    const options = await getStoredOptions();
    const storedOptions = options.storedOptions;
    if (!storedOptions[name]) storedOptions[name] = { value: defaultOptions[name].value };
    storedOptions[name].value = value;
    _savingLocally = true;
    await saveStoredOptions(storedOptions);
    setOptions(storedOptions);
    if (name === "onDuplicateTabDetected") setBadgeIcon();
    else if (name === "showBadgeIfNoDuplicateTabs" || name === "badgeColorNoDuplicateTabs" || name === "badgeColorDuplicateTabs") updateBadgeStyle();
    if (refresh) refreshGlobalDuplicateTabsInfo();
};

const options = {};

const setOptions = (storedOptions) => {
    options.autoCloseTab = storedOptions.onDuplicateTabDetected.value === "A";
    options.defaultTabBehavior = storedOptions.onRemainingTab.value === "B";
    options.activateKeptTab = storedOptions.onRemainingTab.value === "A";
    options.keepNewerTab = storedOptions.keepTabBasedOnAge.value === "N";
    options.keepReloadOlderTab = storedOptions.keepTabBasedOnAge.value === "R";
    options.keepTabWithHttps = storedOptions.keepTabWithHttps.value;
    options.keepPinnedTab = storedOptions.keepPinnedTab.value;
    options.keepActiveTab = storedOptions.keepActiveTab.value;
    options.ignoreHashPart = storedOptions.ignoreHashPart.value;
    options.ignoreSearchPart = storedOptions.ignoreSearchPart.value;
    options.ignoredQueryParameters = storedOptions.ignoredQueryParameters.value
        .split(/[\s,]+/)
        .map(parameter => parameter.trim())
        .filter(Boolean);
    options.ignorePathPart = storedOptions.ignorePathPart.value;
    options.compareWithTitle = storedOptions.titleMatchMode.value === "T";
    options.requireTitleMatch = storedOptions.titleMatchMode.value === "U";
    options.titleSimilarityThreshold = storedOptions.titleSimilarityThreshold.value;
    options.ignore3w = storedOptions.ignore3w.value;
    options.caseInsensitive = storedOptions.caseInsensitive.value;
    options.searchInAllWindows = storedOptions.scope.value === "A" || storedOptions.scope.value === "CA";
    options.searchPerContainer = storedOptions.scope.value === "CC" || storedOptions.scope.value === "CA";
    options.prioritizeActiveWindow = storedOptions.prioritizeActiveWindow.value;
    options.whiteList = whiteListToPattern(storedOptions.whiteList.value);
    options.urlRules = parseUrlRules(storedOptions.urlRules.value);
    options.titleRegexRules = parsePatternRules(storedOptions.titleRegexRules.value);
    options.badgeColorDuplicateTabs = storedOptions.badgeColorDuplicateTabs.value;
    options.badgeColorNoDuplicateTabs = storedOptions.badgeColorNoDuplicateTabs.value;
    options.showBadgeIfNoDuplicateTabs = storedOptions.showBadgeIfNoDuplicateTabs.value;
    options.skipBlankTabs = storedOptions.skipBlankTabs.value;
    options.openPopupOnDuplicateDetected = storedOptions.openPopupOnDuplicateDetected.value;
    options.hideWhitelistedTabs = storedOptions.hideWhitelistedTabs.value;
    options.theme = storedOptions.theme.value;
};

const environment = {
    isFirefox: false,
    isChrome: false
};

const setEnvironment = (storedOptions) => {
    if (storedOptions.environment.value === "firefox") {
        environment.isFirefox = true;
        environment.isChrome = false;
    }
    else if (storedOptions.environment.value === "chrome") {
        environment.isFirefox = false;
        environment.isChrome = true;
    }
};

const isPanelOptionOpen = async () => {
    const contexts = await chrome.runtime.getContexts({});
    const popupUrl = chrome.runtime.getURL("popup/popup.html");
    const optionPageUrl = chrome.runtime.getURL("optionPage/optionPage.html");
    return contexts.some(ctx => ctx.contextType === "POPUP" ||
        (ctx.contextType === "TAB" && ctx.documentUrl && (
            ctx.documentUrl.startsWith(popupUrl) ||
            ctx.documentUrl.startsWith(optionPageUrl)
        )));
};

const escapeRegexChar = (ch) => ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

const _parseListItems = (stored) => {
    if (typeof stored === "string" && stored.trimStart().startsWith("[")) {
        try {
            const arr = JSON.parse(stored);
            if (Array.isArray(arr)) return arr.map(item => ({ value: String(item.value || ""), enabled: item.enabled !== false })).filter(item => item.value);
        } catch {
            // fall through to legacy
        }
    }
    return typeof stored === "string"
        ? stored.split("\n").map(v => ({ value: v.trim(), enabled: true })).filter(item => item.value)
        : [];
};

const whiteListToPattern = (whiteList) => {
    const MAX_WILDCARDS = 5;
    const whiteListPatterns = new Set();
    const items = _parseListItems(whiteList);
    for (const { value: whiteListLine, enabled } of items) {
        if (!enabled) continue;
        const regexMatch = whiteListLine.match(/^\/(.+)\/([gimsuy]*)$/);
        if (regexMatch) {
            try {
                whiteListPatterns.add(new RegExp(regexMatch[1], regexMatch[2].replace(/[gy]/g, "")));
            } catch {
                // ignore: invalid regex in whitelist rule
            }
        } else {
            const normalizedLine = whiteListLine.replace(/\/$/, "");
            if ((normalizedLine.match(/\*/g) || []).length > MAX_WILDCARDS) continue;
            const length = normalizedLine.length;
            let pattern = "^";
            for (let index = 0; index < length; index += 1) {
                const character = normalizedLine.charAt(index);
                pattern = (character === "*") ? `${pattern}.*` : pattern + escapeRegexChar(character);
            }
            whiteListPatterns.add(new RegExp(`${pattern}\\/?$`));
        }
    }
    return Array.from(whiteListPatterns);
};

const parsePatternRules = (storedValue) => {
    const MAX_LINE_LENGTH = 200;
    const MAX_WILDCARDS = 5;
    const results = [];
    const items = _parseListItems(storedValue);
    for (const { value: rawLine, enabled } of items) {
        if (!enabled) continue;
        const line = rawLine.trim().slice(0, MAX_LINE_LENGTH);
        if (!line) continue;
        const regexMatch = line.match(/^\/(.+)\/([gimsuy]*)$/);
        if (regexMatch) {
            try {
                results.push({ type: "group", source: line, regex: new RegExp(regexMatch[1], regexMatch[2].replace(/[gy]/g, "")) });
            } catch {
                // ignore: invalid regex in pattern rule
            }
        } else {
            if ((line.match(/\*/g) || []).length > MAX_WILDCARDS) continue;
            let pattern = "^";
            for (const ch of line) pattern = ch === "*" ? `${pattern}.*` : pattern + escapeRegexChar(ch);
            results.push({ type: "group", source: line, regex: new RegExp(`${pattern}$`) });
        }
    }
    return results;
};

const parseUrlRules = (jsonText) => {
    const MAX_LINE_LENGTH = 200;
    const MAX_WILDCARDS = 5;
    let rows = [];
    try {
        rows = JSON.parse(jsonText);
    } catch {
        // ignore: invalid JSON in urlRules storage value
    }
    if (!Array.isArray(rows)) rows = [];
    const results = [];
    for (const row of rows) {
        if (!row || !row.type || !row.pattern) continue;
        if (row.enabled === false) continue;
        const { type } = row;
        const line = String(row.pattern).trim().slice(0, MAX_LINE_LENGTH);
        if (!line) continue;
        if (type === "group") {
            const regexMatch = line.match(/^\/(.+)\/([gimsuy]*)$/);
            if (regexMatch) {
                try {
                    results.push({ type: "group", source: line, regex: new RegExp(regexMatch[1], regexMatch[2].replace(/[gy]/g, "")) });
                } catch {
                    // ignore: invalid regex in group rule
                }
            } else {
                if ((line.match(/\*/g) || []).length > MAX_WILDCARDS) continue;
                let pattern = "";
                for (const ch of line) pattern = ch === "*" ? `${pattern}.*` : pattern + escapeRegexChar(ch);
                results.push({ type: "group", source: line, regex: new RegExp(pattern) });
            }
        } else if (type === "normalize") {
            const regexMatch = line.match(/^\/(.+)\/([gimsuy]*)$/);
            if (regexMatch) {
                try {
                    results.push({ type: "url", regex: new RegExp(regexMatch[1], regexMatch[2].replace(/[gy]/g, "")) });
                } catch {
                    // ignore: invalid regex in normalize rule
                }
            } else {
                const wildcards = (line.match(/\*/g) || []).length;
                if (wildcards > MAX_WILDCARDS) continue;
                let pattern = "^";
                for (const ch of line) pattern = ch === "*" ? `${pattern}.*` : pattern + escapeRegexChar(ch);
                const normalized = line.replace(/\*/g, "x");
                results.push({ type: "hostname", regex: new RegExp(`${pattern}$`), normalized, _wc: wildcards });
            }
        } else if (type === "pathDepth") {
            const wildcards = (line.match(/\*/g) || []).length;
            if (wildcards > MAX_WILDCARDS) continue;
            const depth = Math.max(1, parseInt(row.depth, 10) || 1);
            let hostnamePattern = "^";
            for (const ch of line) hostnamePattern = ch === "*" ? `${hostnamePattern}.*` : hostnamePattern + escapeRegexChar(ch);
            results.push({ type: "pathdepth", regex: new RegExp(`${hostnamePattern}$`), depth, _wc: wildcards });
        } else if (type === "stripParams" || type === "keepParams") {
            const wildcards = (line.match(/\*/g) || []).length;
            if (wildcards > MAX_WILDCARDS) continue;
            const rawParams = Array.isArray(row.params) ? row.params : [];
            const params = rawParams.map(p => String(p).trim()).filter(Boolean).slice(0, 20);
            if (params.length === 0) continue;
            let urlPattern = "";
            for (const ch of line) urlPattern = ch === "*" ? `${urlPattern}.*` : urlPattern + escapeRegexChar(ch);
            const runtimeType = type === "stripParams" ? "stripparams" : "keepparams";
            results.push({ type: runtimeType, regex: new RegExp(urlPattern), params, _wc: wildcards });
        }
    }
    // Sort normalization rules by specificity: exact hostname patterns (0 wildcards) beat wildcard
    // patterns. url (regex) rules have no natural specificity and sort last. Group rules keep
    // their original order (first-match-wins is intentional for grouping).
    const normRules = [];
    const groupRules = [];
    for (const r of results) {
        (r.type === "group" ? groupRules : normRules).push(r);
    }
    normRules.sort((a, b) => {
        const wA = a._wc ?? Infinity;
        const wB = b._wc ?? Infinity;
        return wA === wB ? 0 : wA < wB ? -1 : 1;
    });
    for (const r of normRules) delete r._wc;
    return [...normRules, ...groupRules];
};