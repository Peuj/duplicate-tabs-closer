"use strict";

let activeWindowId = chrome.windows.WINDOW_ID_NONE;
let lastDuplicateTabs = null;
let panelInitialized = false;
let closePopup = false;
let groupedView = false;
let lastNbRows = 0;
let _renderGen = 0;
let monitoringPaused = false;
let _highlightOnOpen = false;
let titleSimilarityThresholdPopupVisible = true;

const _saveUrlRules = () => {
    const widgetEl = document.getElementById("urlRulesWidget");
    if (!widgetEl) return;
    saveOption("urlRules", collectUrlRulesJson(widgetEl), true);
};

const _saveTitleRegexRules = () => {
    const widgetEl = document.getElementById("titleRegexRules");
    if (!widgetEl) return;
    saveOption("titleRegexRules", collectListWidgetJson(widgetEl), true);
};

const toggleShrunkMode = (checked) => {
    getElements(".list-group-form").forEach(el => el.classList.toggle("shrunk", checked));
    if (!checked && document.getElementById("optionHeader").classList.contains("collapsed")) {
        toggleExpendOptions(true);
    }
};

const applyTwoColumnsMode = (enabled) => {
    document.body.classList.toggle("two-columns", enabled);
    const pauseBtn = document.getElementById("pauseMonitorBtn");
    if (enabled) {
        const dtcHeader = document.querySelector("#duplicateTabsCard .card-header");
        if (pauseBtn && dtcHeader) dtcHeader.appendChild(pauseBtn);
    } else {
        const optionHeaderFlex = document.querySelector("#optionHeader .d-flex");
        if (pauseBtn && optionHeaderFlex) optionHeaderFlex.insertBefore(pauseBtn, optionHeaderFlex.firstChild);
    }
    resizeDuplicateTabsPanel(false);
};

const applyShowOptions = (visible) => {
    document.body.classList.toggle("options-hidden", !visible);
    const btn = document.getElementById("toggleOptionsPanelBtn");
    if (btn) btn.classList.toggle("active", !visible);
    resizeDuplicateTabsPanel(false);
};

const toggleExpendOptions = (resize) => {
    document.getElementById("optionHeader").classList.toggle("collapsed");
    if (resize) resizeDuplicateTabsPanel();
};

const toggleExpendGroup = (eventId, isTitleClickEvent, pinned, resize) => {
    if (isTitleClickEvent) {
        const groupId = eventId.replace("Title", "Group");
        document.getElementById(groupId).classList.toggle("collapsed");
        resizeDuplicateTabsPanel();
    }
    else {
        const groupId = eventId.replace("Pinned", "Group");
        const pinnedEls = getElements(".pinned");
        if (pinnedEls.length) pinnedEls.at(-1).classList.remove("last-list-group");
        const group = document.getElementById(groupId);
        if (!group) return;
        group.classList.toggle("collapsed", !pinned);
        group.classList.toggle("pinned", pinned);
        if (resize) resizeDuplicateTabsPanel();
        const pinnedElsAfter = getElements(".pinned");
        if (pinnedElsAfter.length) pinnedElsAfter.at(-1).classList.add("last-list-group");
    }
};

const setDuplicateTabsTable = async (duplicateTabs) => {
    _renderGen += 1;
    const gen = _renderGen;
    const sameList = duplicateTabs !== null && lastDuplicateTabs !== null &&
        Array.isArray(duplicateTabs) && Array.isArray(lastDuplicateTabs) &&
        duplicateTabs.length === lastDuplicateTabs.length &&
        duplicateTabs.every((t, i) => t.id === lastDuplicateTabs[i].id &&
            t.isRetained === lastDuplicateTabs[i].isRetained &&
            t.whitelisted === lastDuplicateTabs[i].whitelisted);
    if (sameList) return;
    const isFirstRender = lastDuplicateTabs === null;
    const highlightTabId = isFirstRender ? _highlightOnOpen : false;
    if (isFirstRender) _highlightOnOpen = false;
    const newTabIds = new Set(highlightTabId !== null && highlightTabId !== false && duplicateTabs
            ? duplicateTabs.filter(t => t.id === highlightTabId).map(t => t.id)
            : !isFirstRender && duplicateTabs
                ? duplicateTabs.filter(t => !lastDuplicateTabs.some(p => p.id === t.id) && !t.isRetained).map(t => t.id)
                : []);
    const expandedGroups = new Set();
    if (groupedView) {
        document.querySelectorAll(".tr-group-header:not(.collapsed)").forEach(header => {
            expandedGroups.add(header.dataset.groupTabIds.split(",")[0]);
        });
    }
    const isUpdate = panelInitialized;
    panelInitialized = true;
    lastDuplicateTabs = duplicateTabs ? Array.from(duplicateTabs) : null;
    const tbody = document.getElementById("duplicateTabsTableBody");
    tbody.replaceChildren();
    const closeBtn = document.getElementById("closeDuplicateTabsBtn");
    const groupBtn = document.getElementById("groupDuplicateTabsBtn");
    const hideBtn = document.getElementById("hideWhitelistedTabsBtn");
    if (duplicateTabs) {
        const rows = groupedView
            ? buildGroupedDuplicateTabRows(duplicateTabs, activeWindowId)
            : buildDuplicateTabRows(duplicateTabs, activeWindowId);
        if (newTabIds.size > 0) {
            rows.forEach(r => {
                const id = parseInt(r.getAttribute("tabId"), 10);
                if (!isNaN(id) && newTabIds.has(id)) r.classList.add("tab-row-new");
            });
        }
        const CHUNK = 40;
        for (let i = 0; i < rows.length; i += CHUNK) {
            if (_renderGen !== gen) return;
            const frag = document.createDocumentFragment();
            rows.slice(i, i + CHUNK).forEach(r => frag.appendChild(r));
            tbody.appendChild(frag);
            if (i === 0) resizeDuplicateTabsPanel(isUpdate);
            if (i + CHUNK < rows.length) await new Promise(r => requestAnimationFrame(r));
        }
        if (_renderGen !== gen) return;
        if (groupedView && (expandedGroups.size > 0 || newTabIds.size > 0)) {
            tbody.querySelectorAll(".tr-group-header").forEach(header => {
                const groupIds = header.dataset.groupTabIds.split(",");
                const shouldExpand = expandedGroups.has(groupIds[0]) ||
                    (newTabIds.size > 0 && groupIds.map(Number).some(id => newTabIds.has(id)));
                if (!shouldExpand) return;
                header.classList.remove("collapsed");
                let row = header.nextElementSibling;
                while (row && row.classList.contains("group-row")) {
                    row.classList.remove("group-collapsed");
                    row = row.nextElementSibling;
                }
            });
            resizeDuplicateTabsPanel();
        }
        if (newTabIds.size > 0) {
            const firstNewRow = tbody.querySelector(".tab-row-new");
            if (firstNewRow) firstNewRow.scrollIntoView({ block: "nearest" });
        }
        setDuplicateTableButtonsEnabled(closeBtn, groupBtn, hideBtn, true);
    }
    else {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.className = "td-tab-text";
        td.colSpan = 3;
        const em = document.createElement("em");
        em.textContent = monitoringPaused
            ? chrome.i18n.getMessage("monitoringPaused")
            : `${chrome.i18n.getMessage("noDuplicateTabs")}.`;
        td.appendChild(em);
        tr.appendChild(td);
        tbody.appendChild(tr);
        resizeDuplicateTabsPanel(isUpdate);
        setDuplicateTableButtonsEnabled(closeBtn, groupBtn, hideBtn, false);
    }
    hideBtn.dataset.wlCount = String(duplicateTabs ? duplicateTabs.filter(t => t.whitelisted).length : 0);
};

const resizeDuplicateTabsPanel = (refresh) => {
    const tbody = document.getElementById("duplicateTabsTableBody");
    const nbRows = lastDuplicateTabs
        ? (groupedView
            ? (tbody && tbody.children.length > 0
                ? tbody.querySelectorAll("tr:not(.group-collapsed)").length
                : new Set(lastDuplicateTabs.map(t => t.groupIndex)).size)
            : lastDuplicateTabs.length)
        : 1;
    const container = document.getElementById("duplicateTabsTableContainer");
    if (document.body.classList.contains("two-columns")) {
        const dtcBody = document.getElementById("duplicateTabsCard").querySelector(".card-body");
        container.style.height = "";
        container.style.maxHeight = `${dtcBody.offsetHeight}px`;
        const moreRows = nbRows > lastNbRows;
        requestAnimationFrame(() => {
            const overflows = container.scrollHeight > container.clientHeight;
            container.classList.toggle("table-scrollable-overflow", overflows);
            if (!overflows) {
                clearTimeout(highlightBottomScrollShadowTimer);
                container.classList.remove("highlight-scroll-bottom");
            }
            if (refresh && overflows && moreRows) highlightBottomScrollShadow();
        });
    } else {
        const maxOptionsCardHeight = 432;
        const rowHeight = 26;
        const minRow = 2;
        const maxRows = Math.min(nbRows, Math.floor((maxOptionsCardHeight - document.getElementById("optionsCard").offsetHeight + (minRow * rowHeight)) / rowHeight));
        container.style.maxHeight = "";
        container.classList.toggle("table-scrollable-overflow", nbRows > maxRows);
        if (nbRows <= maxRows) {
            clearTimeout(highlightBottomScrollShadowTimer);
            container.classList.remove("highlight-scroll-bottom");
        }
        if (refresh && nbRows > maxRows && nbRows > lastNbRows) highlightBottomScrollShadow();
        if (maxRows > 0) container.style.height = `${maxRows * rowHeight}px`;
        else container.style.height = "";
    }
    lastNbRows = nbRows;
};

const setPanelOptions = async () => {
    const { storedOptions, lockedKeys } = await getStoredOptions();
    let collapseOptions = true;
    for (const storedOption in storedOptions) {
        const value = storedOptions[storedOption].value;
        const isLockedKey = lockedKeys.includes(storedOption);
        if (storedOption === "environment") {
            if (value === "chrome") getElements(".containerItem").forEach(el => el.classList.toggle("hidden", true));
        }
        else if (storedOption === "ignoredQueryParameters") {
            const el = document.getElementById(storedOption);
            if (el) el.value = value;
            if (isLockedKey && el) el.disabled = true;
        }
        else if (storedOption === "urlRules") {
            const widgetEl = document.getElementById("urlRulesWidget");
            if (widgetEl) {
                widgetEl.replaceChildren();
                let rules = null;
                try {
                    rules = JSON.parse(value);
                } catch {
                    // ignore: invalid JSON in urlRules storage value
                }
                const rulesArr = Array.isArray(rules) ? rules : [];
                rulesArr.forEach(rule => widgetEl.appendChild(buildUrlRuleRow(rule, _saveUrlRules, { readOnly: true })));
                if (isLockedKey) {
                    widgetEl.querySelectorAll("input, select, button").forEach(input => {
                        input.disabled = true;
                    });
                }
            }
        }
        else if (storedOption === "titleRegexRules") {
            const widgetEl = document.getElementById("titleRegexRules");
            if (widgetEl) {
                widgetEl.replaceChildren();
                parseListWidgetItems(value).forEach(item => widgetEl.appendChild(buildListWidgetRow(item, _saveTitleRegexRules, { readOnly: true, labelFn: v => `Match title '${v}'` })));
                if (isLockedKey) {
                    widgetEl.querySelectorAll("input, button").forEach(inputEl => {
                        inputEl.disabled = true;
                    });
                }
            }
        }
        else {
            const el = document.getElementById(storedOption);
            // checkbox
            if (typeof (value) === "boolean") {
                if (el) el.checked = value;
                if (storedOption.endsWith("Pinned")) {
                    toggleExpendGroup(storedOption, false, value, false);
                    collapseOptions = collapseOptions && !value;
                }
                else if (storedOption === "shrunkMode") toggleShrunkMode(value);
                else if (storedOption === "closePopup") closePopup = value;
                else if (storedOption === "popupGroupedView") {
                    groupedView = value;
                    updateGroupButton(value);
                }
                else if (storedOption === "hideWhitelistedTabs") {
                    updateHideWhitelistedButton(value);
                }
                else if (storedOption === "popupShowOptions") applyShowOptions(value);
            }
            // number input
            else if (typeof (value) === "number") {
                if (el) el.value = value;
            }
            // combobox
            else {
                const opt = getElement(`#${storedOption} option[value='${value}']`);
                if (opt) opt.selected = true;
                if (storedOption === "onDuplicateTabDetected") changeAutoCloseOptionState(value, false);
                else if (storedOption === "theme") applyTheme(value);
                else if (storedOption === "popupTwoColumns") applyTwoColumnsMode(value === "2");
                else if (storedOption === "titleMatchMode") updateTitleMatchModeDependents(value);
            }
            if (isLockedKey && el) el.disabled = true;
        }
    }
    if (collapseOptions) toggleExpendOptions(false);
    applyPopupRuleVisibility(storedOptions);
    updateIgnorePathPartDependents(storedOptions.ignorePathPart ? storedOptions.ignorePathPart.value : false);
    updateTitleMatchModeDependents(storedOptions.titleMatchMode ? storedOptions.titleMatchMode.value : "N");
    const sessionData = await chrome.storage.session.get(["autoOpenedPopup", "autoOpenedTabId"]);
    if (sessionData.autoOpenedPopup) {
        await chrome.storage.session.remove(["autoOpenedPopup", "autoOpenedTabId"]);
        _highlightOnOpen = sessionData.autoOpenedTabId ?? null;
        document.getElementById("optionHeader").classList.add("collapsed");
        resizeDuplicateTabsPanel();
    }
    if (document.body.classList.contains("two-columns")) document.getElementById("optionHeader").classList.remove("collapsed");
};

const applyPausedState = (paused) => {
    monitoringPaused = paused;
    applyPausedStateUI(paused);
};

const updateTitleMatchModeDependents = (value) => {
    const showTitleDependents = value === "T";
    const thresh = document.getElementById("titleSimilarityThreshold");
    if (thresh) thresh.disabled = !showTitleDependents;
    const threshRow = thresh?.closest(".checkboxes");
    if (threshRow) threshRow.classList.toggle("hidden", !showTitleDependents || !titleSimilarityThresholdPopupVisible);
    const titleRulesEl = document.getElementById("titleRegexRules");
    const titleRulesRow = titleRulesEl?.closest(".checkboxes");
    const titleRulesCount = titleRulesEl ? titleRulesEl.querySelectorAll(".list-widget-row").length : 0;
    if (titleRulesRow) titleRulesRow.classList.toggle("hidden", !showTitleDependents || titleRulesCount === 0);
    const titleSubtitle = document.getElementById("titlePatternRulesSubtitle");
    if (titleSubtitle) titleSubtitle.classList.toggle("hidden", !showTitleDependents || (!titleSimilarityThresholdPopupVisible && titleRulesCount === 0));
};

const updateUrlRulesSubtitleVisibility = () => {
    const subtitle = document.getElementById("urlRulesSubtitle");
    if (!subtitle) return;
    const anyVisible = ["caseInsensitive", "ignore3w", "ignoreHashPart", "ignoreSearchPart", "ignoredQueryParameters", "ignorePathPart", "urlRulesWidget"].some(id => {
        const el = document.getElementById(id);
        return el && !el.closest(".checkboxes").classList.contains("hidden");
    });
    subtitle.classList.toggle("hidden", !anyVisible);
};

const applyPopupRuleVisibility = (storedOptions) => {
    const rules = [
        "caseInsensitive", "ignore3w", "ignoreHashPart", "ignoreSearchPart", "ignoredQueryParameters",
        "ignorePathPart", "titleMatchMode"
    ];
    rules.forEach(rule => {
        const visible = storedOptions[`${rule}_popup`] ? storedOptions[`${rule}_popup`].value : true;
        const el = document.getElementById(rule);
        if (el) el.closest(".checkboxes").classList.toggle("hidden", !visible);
    });
    let urlRulesCount = 0;
    try {
        urlRulesCount = JSON.parse(storedOptions.urlRules?.value ?? "[]").length;
    } catch {
        // ignore: invalid JSON in urlRules storage value
    }
    const urlRulesWidgetEl = document.getElementById("urlRulesWidget");
    if (urlRulesWidgetEl) urlRulesWidgetEl.closest(".checkboxes").classList.toggle("hidden", urlRulesCount === 0);
    updateUrlRulesSubtitleVisibility();
    titleSimilarityThresholdPopupVisible = storedOptions.titleSimilarityThreshold_popup ? storedOptions.titleSimilarityThreshold_popup.value : true;
    const titleMatchValue = storedOptions.titleMatchMode ? storedOptions.titleMatchMode.value : "N";
    updateTitleMatchModeDependents(titleMatchValue);
};

const handleMessage = (message) => {
    if (message.action === "updateDuplicateTabsTable") setDuplicateTabsTable(message.data.duplicateTabs);
    if (message.action === "setStoredOption" && message.data.name.endsWith("_popup")) {
        const rule = message.data.name.replace("_popup", "");
        const visible = message.data.value;
        if (rule === "titleSimilarityThreshold") {
            titleSimilarityThresholdPopupVisible = visible;
            const titleMatchModeEl = document.getElementById("titleMatchMode");
            updateTitleMatchModeDependents(titleMatchModeEl ? titleMatchModeEl.value : "N");
        } else {
            const el = document.getElementById(rule);
            if (el) el.closest(".checkboxes").classList.toggle("hidden", !visible);
            updateUrlRulesSubtitleVisibility();
        }
        resizeDuplicateTabsPanel();
    }
    if (message.action === "setStoredOption" && message.data.name === "titleMatchMode") {
        updateTitleMatchModeDependents(message.data.value);
        resizeDuplicateTabsPanel();
    }
    if (message.action === "setStoredOption" && message.data.name === "ignoredQueryParameters") {
        const el = document.getElementById("ignoredQueryParameters");
        if (el) el.value = message.data.value;
        resizeDuplicateTabsPanel();
    }
    if (message.action === "setStoredOption" && message.data.name === "titleRegexRules") {
        const widgetEl = document.getElementById("titleRegexRules");
        if (widgetEl) {
            widgetEl.replaceChildren();
            parseListWidgetItems(message.data.value).forEach(item => widgetEl.appendChild(buildListWidgetRow(item, _saveTitleRegexRules, { readOnly: true, labelFn: v => `Match title '${v}'` })));
        }
        const titleMatchModeEl = document.getElementById("titleMatchMode");
        updateTitleMatchModeDependents(titleMatchModeEl ? titleMatchModeEl.value : "N");
        resizeDuplicateTabsPanel();
    }
    if (message.action === "setStoredOption" && message.data.name === "urlRules") {
        let count = 0;
        try {
            count = JSON.parse(message.data.value).length;
        } catch {
            // ignore: invalid JSON in urlRules storage value
        }
        const urlRulesWidgetEl = document.getElementById("urlRulesWidget");
        if (urlRulesWidgetEl) urlRulesWidgetEl.closest(".checkboxes").classList.toggle("hidden", count === 0);
        updateUrlRulesSubtitleVisibility();
        resizeDuplicateTabsPanel();
    }
    if (message.action === "setStoredOption" && message.data.name === "onDuplicateTabDetected") {
        const opt = getElement(`#onDuplicateTabDetected option[value='${message.data.value}']`);
        if (opt) opt.selected = true;
        changeAutoCloseOptionState(message.data.value, true);
    }
};

chrome.runtime.onMessage.addListener(handleMessage);

 
const loadListenerEvents = () => {

    /* Save checkbox settings */
    getElements("input[type='checkbox']").forEach(el => el.addEventListener("change", function () {
        if (this.id.endsWith("Pinned")) toggleExpendGroup(this.id, false, this.checked, true);
        else if (this.id === "shrunkMode") toggleShrunkMode(this.checked);
        else if (this.id === "ignorePathPart") {
            updateIgnorePathPartDependents(this.checked);
        }
        const refresh = this.className.includes("checkbox-filter") ||
            this.id === "keepTabWithHttps" ||
            this.id === "keepPinnedTab";
        saveOption(this.id, this.checked, refresh);
    }));

    /* Save combobox settings */
    getElements(".list-group select").forEach(el => el.addEventListener("change", function (event) {
        event.stopPropagation();
        const refresh = this.id === "scope" || this.id === "keepTabBasedOnAge" || this.id === "titleMatchMode";
        saveOption(this.id, this.value, refresh);
        if (this.id === "onDuplicateTabDetected") changeAutoCloseOptionState(this.value, true);
        else if (this.id === "popupTwoColumns") applyTwoColumnsMode(this.value === "2");
        else if (this.id === "titleMatchMode") updateTitleMatchModeDependents(this.value);
    }));

    /* Save title similarity threshold */
    const threshEl = document.getElementById("titleSimilarityThreshold");
    if (threshEl) threshEl.addEventListener("change", function () {
        const parsed = parseInt(this.value, 10);
        const val = Math.min(100, Math.max(1, isNaN(parsed) ? 100 : parsed));
        this.value = val;
        saveOption("titleSimilarityThreshold", val, true);
    });

    const ignoredQueryParametersEl = document.getElementById("ignoredQueryParameters");
    if (ignoredQueryParametersEl) ignoredQueryParametersEl.addEventListener("change", function () {
        saveOption("ignoredQueryParameters", this.value, true);
    });

    /* Pause/resume monitoring */
    const pauseBtn = document.getElementById("pauseMonitorBtn");
    if (pauseBtn) pauseBtn.addEventListener("click", () => {
        sendMessage("toggleMonitorPause").then(resp => {
            if (resp) applyPausedState(resp.paused);
        });
    });

    registerPauseListener(applyPausedState);

    /* Open Option tab */
    const gearBtn = getElement(".fa-gear");
    if (gearBtn) gearBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        chrome.runtime.openOptionsPage();
        window.close();
    });

    /* Active selected tab (delegated) */
    const table = document.getElementById("duplicateTabsTable");
    if (table) registerDuplicateTableClickHandler(table, resizeDuplicateTabsPanel);

    /* Close all */
    const closeBtn = document.getElementById("closeDuplicateTabsBtn");
    if (closeBtn) closeBtn.addEventListener("click", function () {
        if (!this.classList.contains("disabled")) {
            const skipWhitelisted = true;
            requestCloseDuplicateTabs(skipWhitelisted);
        }
        if (closePopup) window.close();
    });

    /* Toggle grouped view */
    const groupBtn = document.getElementById("groupDuplicateTabsBtn");
    if (groupBtn) groupBtn.addEventListener("click", function () {
        if (this.classList.contains("disabled")) return;
        groupedView = !groupedView;
        updateGroupButton(groupedView);
        saveOption("popupGroupedView", groupedView, false);
        if (lastDuplicateTabs) {
            _renderGen += 1;
            const rows = groupedView
                ? buildGroupedDuplicateTabRows(lastDuplicateTabs, activeWindowId)
                : buildDuplicateTabRows(lastDuplicateTabs, activeWindowId);
            document.getElementById("duplicateTabsTableBody").replaceChildren(...rows);
            resizeDuplicateTabsPanel(false);
        }
    });

    /* Toggle hide whitelisted */
    const hideWhitelistedBtn = document.getElementById("hideWhitelistedTabsBtn");
    if (hideWhitelistedBtn) hideWhitelistedBtn.addEventListener("click", function () {
        if (this.classList.contains("disabled")) return;
        const newValue = !this.classList.contains("active");
        updateHideWhitelistedButton(newValue);
        saveOption("hideWhitelistedTabs", newValue, true);
    });

    /* Toggle options panel visibility */
    const toggleOptionsPanelBtn = document.getElementById("toggleOptionsPanelBtn");
    if (toggleOptionsPanelBtn) toggleOptionsPanelBtn.addEventListener("click", function () {
        const newVisible = this.classList.contains("active");
        applyShowOptions(newVisible);
        saveOption("popupShowOptions", newVisible, false);
    });

    /* Toggle options panel */
    const optionsTitle = document.getElementById("optionsTitle");
    if (optionsTitle) optionsTitle.addEventListener("click", () => {
        toggleExpendOptions(true);
    });

    /* Toggle subitem panels */
    getElements(".list-group-item-title").forEach(el => el.addEventListener("click", function () {
        toggleExpendGroup(this.id, true);
    }));

};

const initialize = async () => {
    const [, windowId, sessionData] = await Promise.all([setPanelOptions(), getActiveWindowId(), chrome.storage.session.get("monitoringPaused")]);
    activeWindowId = windowId;
    monitoringPaused = sessionData.monitoringPaused || false;
    requestGetDuplicateTabs();
    localizePopup();
    loadListenerEvents();
    applyPausedState(monitoringPaused);
};


document.addEventListener("DOMContentLoaded", initialize);