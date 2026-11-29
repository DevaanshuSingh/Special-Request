(() => {
  "use strict";

  const DATA_FILE_PATH = "./data.json";
  const STORAGE_KEY = "archival_compendium_local_entries_v1";

  /** @type {Record<string, unknown>} */
  let originalData = {};
  /** @type {Record<string, string>} */
  let localEntries = {};
  let toastTimer = null;

  // DOM References
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const addEntryBtn = document.getElementById("addEntryBtn");
  const exportBtn = document.getElementById("exportBtn");
  const entriesList = document.getElementById("entriesList");
  const emptyState = document.getElementById("emptyState");
  const emptyStateTitle = document.getElementById("emptyStateTitle");
  const emptyStateDesc = document.getElementById("emptyStateDesc");
  const resetFilterBtn = document.getElementById("resetFilterBtn");
  const statusCount = document.getElementById("statusCount");
  const localBadgeCount = document.getElementById("localBadgeCount");
  const clearLocalBtn = document.getElementById("clearLocalBtn");
  const fileFallbackBanner = document.getElementById("fileFallbackBanner");
  const manualFileInput = document.getElementById("manualFileInput");

  // Modal References
  const modalOverlay = document.getElementById("modalOverlay");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const cancelModalBtn = document.getElementById("cancelModalBtn");
  const entryForm = document.getElementById("entryForm");
  const entryKeyInput = document.getElementById("entryKeyInput");
  const entryValueInput = document.getElementById("entryValueInput");
  const keyHint = document.getElementById("keyHint");
  const formError = document.getElementById("formError");
  const toastEl = document.getElementById("toast");

  /**
   * Checks whether a parsed JSON value is a non-null plain object.
   * @param {unknown} value
   * @returns {value is Record<string, unknown>}
   */
  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  /**
   * Formats any JSON value into a readable string for display and search.
   * @param {unknown} value
   * @returns {string}
   */
  function formatDisplayValue(value) {
    if (typeof value === "string") {
      return value;
    }
    if (value === null || value === undefined) {
      return "";
    }
    return JSON.stringify(value, null, 2);
  }

  /**
   * Loads saved entries from browser Local Storage.
   * @returns {Record<string, string>}
   */
  function loadLocalEntries() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : {};
    } catch (err) {
      console.warn("Unable to read Local Storage entries:", err);
      return {};
    }
  }

  /**
   * Persists local entries to browser Local Storage.
   * @param {Record<string, string>} entries
   */
  function saveLocalEntries(entries) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      return true;
    } catch (err) {
      console.error("Failed to save to Local Storage:", err);
      showToast("Could not save to browser Local Storage.");
      return false;
    }
  }

  /**
   * Loads the local data.json file via fetch.
   */
  async function loadInitialJson() {
    try {
      const response = await fetch(DATA_FILE_PATH, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const parsed = await response.json();
      if (!isPlainObject(parsed)) {
        throw new Error("Expected a JSON object at the root of data.json.");
      }
      originalData = parsed;
      fileFallbackBanner.classList.add("hidden");
    } catch (err) {
      console.warn("Could not automatically fetch data.json:", err);
      originalData = {};
      fileFallbackBanner.classList.remove("hidden");
    }
    render();
  }

  /**
   * Merges original JSON data and Local Storage entries.
   * @returns {Record<string, unknown>}
   */
  function getMergedData() {
    return { ...originalData, ...localEntries };
  }

  /**
   * Builds an ordered list of entries for rendering (newest local entries first, then original order).
   * @returns {Array<{ key: string, valueText: string, isLocal: boolean }>}
   */
  function getDisplayEntries() {
    const merged = getMergedData();
    const localKeys = Object.keys(localEntries);
    const localSet = new Set(localKeys);

    const orderedLocalKeys = [...localKeys].reverse();
    const originalOnlyKeys = Object.keys(merged).filter((k) => !localSet.has(k));
    const orderedKeys = [...orderedLocalKeys, ...originalOnlyKeys];

    return orderedKeys.map((key) => ({
      key,
      valueText: formatDisplayValue(merged[key]),
      isLocal: localSet.has(key),
    }));
  }

  /**
   * Appends text with safe <mark> highlights for matching search terms.
   * @param {HTMLElement} parent
   * @param {string} text
   * @param {string[]} terms
   */
  function appendHighlightedText(parent, text, terms) {
    if (!terms.length || !text) {
      parent.textContent = text;
      return;
    }

    const uniqueTerms = [...new Set(terms)].sort((a, b) => b.length - a.length);
    const escaped = uniqueTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const regex = new RegExp(`(${escaped.join("|")})`, "gi");
    const parts = text.split(regex);

    parts.forEach((part) => {
      if (!part) return;
      const isMatch = uniqueTerms.some((term) => part.toLowerCase() === term);
      if (isMatch) {
        const mark = document.createElement("mark");
        mark.className = "highlight";
        mark.textContent = part;
        parent.appendChild(mark);
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  /**
   * Renders the filtered list of items and updates counts.
   */
  function render() {
    const query = searchInput.value.trim();
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    clearSearchBtn.classList.toggle("hidden", searchInput.value.length === 0);

    const allEntries = getDisplayEntries();
    const filtered = allEntries.filter(({ key, valueText }) => {
      if (!terms.length) return true;
      const haystack = `${key}\n${valueText}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });

    // Update meta counters
    const totalCount = allEntries.length;
    const localCount = Object.keys(localEntries).length;

    if (terms.length) {
      statusCount.textContent = `Showing ${filtered.length} of ${totalCount} ${totalCount === 1 ? "entry" : "entries"}`;
    } else {
      statusCount.textContent = `${totalCount} ${totalCount === 1 ? "entry" : "entries"} in index`;
    }

    if (localCount > 0) {
      localBadgeCount.textContent = `${localCount} saved in Local Storage`;
      localBadgeCount.classList.remove("hidden");
      clearLocalBtn.classList.remove("hidden");
    } else {
      localBadgeCount.classList.add("hidden");
      clearLocalBtn.classList.add("hidden");
    }

    // Render list items
    entriesList.innerHTML = "";

    if (filtered.length === 0) {
      emptyState.classList.remove("hidden");
      if (totalCount === 0) {
        emptyStateTitle.textContent = "Your compendium is empty";
        emptyStateDesc.textContent = "Click the + button next to the search bar to add your first JSON key-value entry.";
        resetFilterBtn.classList.add("hidden");
      } else {
        emptyStateTitle.textContent = "No matching entries found";
        emptyStateDesc.textContent = `No items matched "${query}". Try another keyword or add a new entry.`;
        resetFilterBtn.classList.remove("hidden");
      }
      return;
    }

    emptyState.classList.add("hidden");
    const fragment = document.createDocumentFragment();

    filtered.forEach(({ key, valueText, isLocal }) => {
      const card = document.createElement("article");
      card.className = isLocal ? "entry-card entry-card--local" : "entry-card";
      card.setAttribute("role", "listitem");

      const header = document.createElement("div");
      header.className = "entry-header";

      const title = document.createElement("h2");
      title.className = "entry-key";
      appendHighlightedText(title, key, terms);
      header.appendChild(title);

      if (isLocal) {
        const badges = document.createElement("div");
        badges.className = "entry-badges";

        const badge = document.createElement("span");
        badge.className = "badge-local";
        badge.textContent = "Local";
        badges.appendChild(badge);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "entry-remove-btn";
        removeBtn.title = "Remove from Local Storage";
        removeBtn.setAttribute("aria-label", `Remove local entry ${key}`);
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", () => removeLocalEntry(key));
        badges.appendChild(removeBtn);

        header.appendChild(badges);
      }

      const body = document.createElement("p");
      body.className = "entry-value";
      appendHighlightedText(body, valueText, terms);

      card.appendChild(header);
      card.appendChild(body);
      fragment.appendChild(card);
    });

    entriesList.appendChild(fragment);
  }

  /**
   * Removes a single entry from Local Storage.
   * @param {string} key
   */
  function removeLocalEntry(key) {
    if (!(key in localEntries)) return;
    delete localEntries[key];
    saveLocalEntries(localEntries);
    render();
    showToast(`Removed "${key}" from Local Storage.`);
  }

  /**
   * Opens the Add Entry modal dialog.
   */
  function openModal() {
    entryForm.reset();
    formError.classList.add("hidden");
    formError.textContent = "";
    keyHint.classList.add("hidden");
    keyHint.textContent = "";
    modalOverlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    window.setTimeout(() => entryKeyInput.focus(), 20);
  }

  /**
   * Closes the Add Entry modal dialog.
   */
  function closeModal() {
    modalOverlay.classList.add("hidden");
    document.body.style.overflow = "";
    addEntryBtn.focus();
  }

  /**
   * Checks whether the typed key already exists and displays a subtle hint.
   */
  function updateKeyHint() {
    const key = entryKeyInput.value.trim();
    const merged = getMergedData();
    if (key && Object.prototype.hasOwnProperty.call(merged, key)) {
      keyHint.textContent = "This key already exists in the index — submitting will update its value.";
      keyHint.classList.remove("hidden");
    } else {
      keyHint.classList.add("hidden");
      keyHint.textContent = "";
    }
  }

  /**
   * Handles modal form submission.
   * @param {SubmitEvent} event
   */
  function handleFormSubmit(event) {
    event.preventDefault();
    const key = entryKeyInput.value.trim();
    const value = entryValueInput.value.trim();

    if (!key) {
      formError.textContent = "Please enter a JSON key.";
      formError.classList.remove("hidden");
      entryKeyInput.focus();
      return;
    }

    if (!value) {
      formError.textContent = "Please enter a value for this key.";
      formError.classList.remove("hidden");
      entryValueInput.focus();
      return;
    }

    localEntries[key] = value;
    if (saveLocalEntries(localEntries)) {
      closeModal();
      render();
      showToast(`Saved "${key}" to Local Storage.`);
    }
  }

  /**
   * Merges original data with Local Storage entries and triggers a JSON file download.
   */
  function exportMergedJson() {
    const merged = getMergedData();
    const entryCount = Object.keys(merged).length;
    const jsonString = `${JSON.stringify(merged, null, 2)}\n`;
    const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "data.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`Exported data.json (${entryCount} ${entryCount === 1 ? "entry" : "entries"}).`);
  }

  /**
   * Displays a temporary toast message.
   * @param {string} message
   */
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3200);
  }

  // Event Listeners
  searchInput.addEventListener("input", render);

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchInput.focus();
    render();
  });

  resetFilterBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchInput.focus();
    render();
  });

  addEntryBtn.addEventListener("click", openModal);
  closeModalBtn.addEventListener("click", closeModal);
  cancelModalBtn.addEventListener("click", closeModal);

  modalOverlay.addEventListener("click", (event) => {
    if (event.target === modalOverlay) {
      closeModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  entryKeyInput.addEventListener("input", updateKeyHint);
  entryForm.addEventListener("submit", handleFormSubmit);
  exportBtn.addEventListener("click", exportMergedJson);

  clearLocalBtn.addEventListener("click", () => {
    const count = Object.keys(localEntries).length;
    if (count === 0) return;
    const confirmed = window.confirm(
      `Remove all ${count} ${count === 1 ? "entry" : "entries"} saved in browser Local Storage? Original data.json entries will remain.`
    );
    if (!confirmed) return;
    localEntries = {};
    saveLocalEntries(localEntries);
    render();
    showToast("Cleared Local Storage additions.");
  });

  manualFileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!isPlainObject(parsed)) {
        throw new Error("Root value must be a JSON object.");
      }
      originalData = parsed;
      fileFallbackBanner.classList.add("hidden");
      render();
      showToast(`Loaded ${Object.keys(parsed).length} entries from ${file.name}.`);
    } catch (err) {
      showToast(`Invalid JSON file: ${err.message}`);
    } finally {
      manualFileInput.value = "";
    }
  });

  // Initialize app
  localEntries = loadLocalEntries();
  loadInitialJson();
})();
