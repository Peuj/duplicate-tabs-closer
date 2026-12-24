"use strict";

let activeWindowId = chrome.windows.WINDOW_ID_NONE;
let lastDuplicateTabs = null;
let panelInitialized = false;
let groupedView = false;
let lastNbRows = 0;
let monitoringPaused = false;

const _saveUrlRules = () => {
  const widgetEl = document.getElementById("urlRulesWidget");
  if (!widgetEl) return;
  saveOption("urlRules", collectUrlRulesJson(widgetEl), true);
};

const _saveWhiteList = () => {
  const widgetEl = document.getElementById("whiteList");
  if (!widgetEl) return;
  saveOption("whiteList", collectListWidgetJson(widgetEl), true);
};

const _saveTitleRegexRules = () => {
  const widgetEl = document.getElementById("titleRegexRules");
  if (!widgetEl) return;
  saveOption("titleRegexRules", collectListWidgetJson(widgetEl), true);
};

const initialize = async () => {
  const [, windowId, sessionData] = await Promise.all([setPanelOptions(), getActiveWindowId(), chrome.storage.session.get("monitoringPaused")]);
  monitoringPaused = sessionData.monitoringPaused || false;
  activeWindowId = windowId;
  requestGetDuplicateTabs();
  localizePopup(document.documentElement);
  applyPausedState(monitoringPaused);
};

const applyPausedState = (paused) => {
  monitoringPaused = paused;
  applyPausedStateUI(paused);
};

const updateTitleMatchModeDependents = (value) => {
  const showTitleDependents = value === "T";
  const thresh = document.getElementById("titleSimilarityThreshold");
  if (thresh) thresh.disabled = !showTitleDependents;
  const threshGroup = document.getElementById("titleSimilarityThresholdGroup");
  if (threshGroup) threshGroup.classList.toggle("hidden", !showTitleDependents);
  const titleRulesGroup = document.getElementById("titleRegexRulesGroup");
  if (titleRulesGroup) titleRulesGroup.classList.toggle("hidden", !showTitleDependents);
  const titlePatternLabel = document.getElementById("titlePatternRulesLabel");
  if (titlePatternLabel) titlePatternLabel.classList.toggle("hidden", !showTitleDependents);
};

 
const loadPopupEvents = () => {

  /* Save checkbox settings */
  getElements(".list-group input[type='checkbox']").forEach(el => el.addEventListener("change", function () {
    if (this.id.endsWith("_popup")) {
      saveOption(this.id, this.checked, false);
      return;
    }
    if (this.id === "ignorePathPart") updateIgnorePathPartDependents(this.checked);
    const refresh = this.className.includes("checkbox-filter") ||
      this.id === "keepTabWithHttps" ||
      this.id === "keepPinnedTab" ||
      this.id === "prioritizeActiveWindow" ||
      this.id === "skipBlankTabs" ||
      this.id === "keepActiveTab";
    saveOption(this.id, this.checked, refresh);
  }));

  /* Save combobox settings */
  getElements(".list-group select").forEach(el => el.addEventListener("change", function (event) {
    event.stopPropagation();
    const refresh = this.id === "scope" || this.id === "keepTabBasedOnAge" || this.id === "titleMatchMode";
    saveOption(this.id, this.value, refresh);
    if (this.id === "onDuplicateTabDetected") changeAutoCloseOptionState(this.value, true);
    else if (this.id === "theme") applyTheme(this.value);
    else if (this.id === "scope") updatePrioritizeActiveWindowState(this.value);
    else if (this.id === "titleMatchMode") updateTitleMatchModeDependents(this.value);
  }));

  /* Save badge color settings */
  getElements(".list-group input[type='color']").forEach(el => el.addEventListener("change", function () {
    saveOption(this.id, this.value);
  }));

  /* Save title similarity threshold */
  const threshEl = getElement(".list-group #titleSimilarityThreshold");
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

  /* Save whiteList settings */
  const whiteListAddBtn = document.getElementById("whiteListAdd");
  if (whiteListAddBtn) {
    whiteListAddBtn.addEventListener("click", () => {
      const widgetEl = document.getElementById("whiteList");
      const row = buildListWidgetRow({ value: "" }, _saveWhiteList, { placeholder: "example.com or example.com* or /regex/" });
      widgetEl.appendChild(row);
      row.querySelector(".list-widget-value").focus();
    });
  }

  /* URL rules widget */
  const urlRulesWidgetEl = document.getElementById("urlRulesWidget");
  const urlRulesAddBtn = document.getElementById("urlRulesAdd");
  if (urlRulesAddBtn) {
    urlRulesAddBtn.addEventListener("click", () => {
      const row = buildUrlRuleRow({ type: "group", pattern: "" }, _saveUrlRules);
      urlRulesWidgetEl.appendChild(row);
      row.querySelector(".url-rule-pattern").focus();
    });
  }

  /* Save title pattern rules */
  const titleRegexRulesAddBtn = document.getElementById("titleRegexRulesAdd");
  if (titleRegexRulesAddBtn) {
    titleRegexRulesAddBtn.addEventListener("click", () => {
      const widgetEl = document.getElementById("titleRegexRules");
      const row = buildListWidgetRow({ value: "" }, _saveTitleRegexRules, { placeholder: "Example Site - * or /regex/" });
      widgetEl.appendChild(row);
      row.querySelector(".list-widget-value").focus();
    });
  }

  /* Active selected tab (delegated) */
  const table = document.getElementById("duplicateTabsTable");
  if (table) registerDuplicateTableClickHandler(table, resizeDuplicateTabsPanel);

  /* Pause/resume monitoring */
  const pauseBtn = document.getElementById("pauseMonitorBtn");
  if (pauseBtn) pauseBtn.addEventListener("click", () => {
    sendMessage("toggleMonitorPause").then(resp => {
      if (resp) applyPausedState(resp.paused);
    });
  });

  registerPauseListener(applyPausedState);

  /* Close all */
  const closeBtn = document.getElementById("closeDuplicateTabsBtn");
  if (closeBtn) closeBtn.addEventListener("click", function () {
    if (!this.classList.contains("disabled")) {
      const skipWhitelisted = true;
      requestCloseDuplicateTabs(skipWhitelisted);
    }
  });

  /* Toggle grouped view */
  const groupBtn = document.getElementById("groupDuplicateTabsBtn");
  if (groupBtn) groupBtn.addEventListener("click", function () {
    if (this.classList.contains("disabled")) return;
    groupedView = !groupedView;
    updateGroupButton(groupedView);
    saveOption("popupGroupedView", groupedView, false);
    if (lastDuplicateTabs) {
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

};

const setDuplicateTabsTable = (duplicateTabs) => {
  if (duplicateTabs !== null && areSameArrays(duplicateTabs, lastDuplicateTabs)) return;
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
    const frag = document.createDocumentFragment();
    rows.forEach(r => frag.appendChild(r));
    tbody.appendChild(frag);
    if (groupedView && expandedGroups.size > 0) {
      tbody.querySelectorAll(".tr-group-header").forEach(header => {
        if (expandedGroups.has(header.dataset.groupTabIds.split(",")[0])) {
          header.classList.remove("collapsed");
          let row = header.nextElementSibling;
          while (row && row.classList.contains("group-row")) {
            row.classList.remove("group-collapsed");
            row = row.nextElementSibling;
          }
        }
      });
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
  if (duplicateTabs) resizeDuplicateTabsPanel(isUpdate);
};

const resizeDuplicateTabsPanel = (refresh) => {
  const maxOptionsCardHeight = 720.5;
  const minRow = 3;
  const rowHeight = 26;
  const tbody = document.getElementById("duplicateTabsTableBody");
  const nbRows = lastDuplicateTabs
    ? (tbody ? tbody.querySelectorAll("tr:not(.group-collapsed)").length : lastDuplicateTabs.length)
    : 1;
  const maxRows = Math.min(nbRows, Math.floor((maxOptionsCardHeight - document.getElementById("optionsCard").offsetHeight + (minRow * rowHeight)) / rowHeight));
  const container = document.getElementById("duplicateTabsTableContainer");
  container.classList.toggle("table-scrollable-overflow", nbRows > maxRows);
  if (nbRows <= maxRows) {
    clearTimeout(highlightBottomScrollShadowTimer);
    container.classList.remove("highlight-scroll-bottom");
  }
  if (refresh && nbRows > maxRows && nbRows > lastNbRows) highlightBottomScrollShadow();
  lastNbRows = nbRows;
  if (maxRows > 0) container.style.height = `${maxRows * rowHeight}px`;
  else container.style.height = "";
};

const setPanelOption = (details) => {
  const storedOption = details.storedOption;
  const value = details.value;
  const resize = details.resize || false;
  const isLockedKey = details.isLockedKey || false;
  if (storedOption === "environment" && value === "chrome") {
    getElements(".containerItem").forEach(el => el.classList.toggle("hidden", true));
  }
  else if (storedOption === "whiteList") {
    const widgetEl = document.getElementById("whiteList");
    if (!widgetEl) return;
    widgetEl.replaceChildren();
    parseListWidgetItems(value).forEach(item => widgetEl.appendChild(buildListWidgetRow(item, _saveWhiteList, { placeholder: "example.com or example.com* or /regex/" })));
    if (isLockedKey) {
        widgetEl.querySelectorAll("input, button").forEach(inputEl => {
            inputEl.disabled = true;
        });
    }
  }
  else if (storedOption === "urlRules") {
    const widgetEl = document.getElementById("urlRulesWidget");
    if (!widgetEl) return;
    widgetEl.replaceChildren();
    let rules = null;
    try {
      rules = JSON.parse(value);
    } catch {
      // ignore: invalid JSON in urlRules storage value
    }
    if (!Array.isArray(rules)) rules = [];
    rules.forEach(rule => widgetEl.appendChild(buildUrlRuleRow(rule, _saveUrlRules)));
    if (isLockedKey) {
      widgetEl.querySelectorAll("input, select, button").forEach(el => {
        el.disabled = true;
      });
    }
  }
  else if (storedOption === "titleRegexRules") {
    const widgetEl = document.getElementById("titleRegexRules");
    if (!widgetEl) return;
    widgetEl.replaceChildren();
    parseListWidgetItems(value).forEach(item => widgetEl.appendChild(buildListWidgetRow(item, _saveTitleRegexRules, { placeholder: "Example Site - * or /regex/" })));
    if (isLockedKey) {
        widgetEl.querySelectorAll("input, button").forEach(inputEl => {
            inputEl.disabled = true;
        });
    }
  }
  else if (storedOption === "ignoredQueryParameters") {
    const el = document.getElementById(storedOption);
    if (el) el.value = value;
    if (isLockedKey && el) el.disabled = true;
  }
  else {
    const el = document.getElementById(storedOption);
    if (typeof (value) === "boolean") {
      if (el) el.checked = value;
      if (storedOption === "ignorePathPart") updateIgnorePathPartDependents(value);
      else if (storedOption === "popupGroupedView") {
        groupedView = value;
        updateGroupButton(value);
      }
      else if (storedOption === "hideWhitelistedTabs") {
        updateHideWhitelistedButton(value);
      }
    }
    else if (typeof (value) === "number") {
      if (el) el.value = value;
    }
    else if (typeof value === "string" && value.startsWith("#")) {
      if (el) el.value = value;
    }
    else {
      const opt = getElement(`#${storedOption} option[value='${value}']`);
      if (opt) opt.selected = true;
      if (storedOption === "onDuplicateTabDetected") changeAutoCloseOptionState(value, resize);
      else if (storedOption === "theme") applyTheme(value);
      else if (storedOption === "scope") updatePrioritizeActiveWindowState(value);
      else if (storedOption === "titleMatchMode") updateTitleMatchModeDependents(value);
    }
    if (isLockedKey && el) el.disabled = true;
  }
};

const setPanelOptions = async () => {
  const response = await sendMessage("getStoredOptions");
  if (!response?.data) {
    console.error("DTC: getStoredOptions failed");
    return;
  }
  const storedOptions = response.data.storedOptions;
  const lockedKeys = response.data.lockedKeys;
  for (const storedOption in storedOptions) {
    setPanelOption({ storedOption, value: storedOptions[storedOption].value, isLockedKey: lockedKeys.includes(storedOption) });
  }
  updateIgnorePathPartDependents(storedOptions.ignorePathPart ? storedOptions.ignorePathPart.value : false);
  updateTitleMatchModeDependents(storedOptions.titleMatchMode ? storedOptions.titleMatchMode.value : "N");
};

const handleMessage = (message) => {
  if (message.action === "updateDuplicateTabsTable") setDuplicateTabsTable(message.data.duplicateTabs);
  if (message.action === "setStoredOption") setPanelOption({ storedOption: message.data.name, value: message.data.value, resize: true });
};

chrome.runtime.onMessage.addListener(handleMessage);

document.addEventListener("DOMContentLoaded", () => {
  initialize();
  loadPopupEvents();
});