(() => {
  "use strict";

  const DATA_FILE_PATH = "./data.json";
  const STORAGE_KEY = "archival_compendium_local_entries_v1";
  const SORT_MODES = ["default", "asc", "desc"];
  const PAGE_SIZE = 21;

  let originalData = {};
  let localEntries = {};
  let sortModeIndex = 0;
  let currentPage = 1;

  const searchInput = document.getElementById("searchInput");
  const addEntryBtn = document.getElementById("addEntryBtn");
  const sortBtn = document.getElementById("sortBtn");
  const exportBtn = document.getElementById("exportBtn");
  const entriesList = document.getElementById("entriesList");
  const emptyState = document.getElementById("emptyState");
  const pagination = document.getElementById("pagination");
  const prevPageBtn = document.getElementById("prevPageBtn");
  const nextPageBtn = document.getElementById("nextPageBtn");
  const pageInfo = document.getElementById("pageInfo");
  const fileFallbackBanner = document.getElementById("fileFallbackBanner");
  const manualFileInput = document.getElementById("manualFileInput");

  const modalOverlay = document.getElementById("modalOverlay");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const cancelModalBtn = document.getElementById("cancelModalBtn");
  const entryForm = document.getElementById("entryForm");
  const entryKeyInput = document.getElementById("entryKeyInput");
  const entryValueInput = document.getElementById("entryValueInput");
  const keyHint = document.getElementById("keyHint");
  const formError = document.getElementById("formError");

  function isPlainObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  function formatDisplayValue(value) {
    if (typeof value === "string") return value;
    if (value === null || value === undefined) return "";
    return JSON.stringify(value, null, 2);
  }

  function loadLocalEntries() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return isPlainObject(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveLocalEntries(entries) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      return true;
    } catch {
      return false;
    }
  }

  async function loadInitialJson() {
    try {
      const response = await fetch(DATA_FILE_PATH, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = await response.json();
      if (!isPlainObject(parsed)) throw new Error("Invalid JSON");
      originalData = parsed;
      fileFallbackBanner.classList.add("hidden");
    } catch {
      originalData = {};
      fileFallbackBanner.classList.remove("hidden");
    }
    render();
  }

  function getMergedData() {
    return { ...originalData, ...localEntries };
  }

  function getDisplayEntries() {
    const merged = getMergedData();
    const localKeys = Object.keys(localEntries);
    const localSet = new Set(localKeys);

    const orderedLocalKeys = [...localKeys].reverse();
    const originalOnlyKeys = Object.keys(merged).filter((k) => !localSet.has(k));
    const orderedKeys = [...orderedLocalKeys, ...originalOnlyKeys];

    const list = orderedKeys.map((key) => ({
      key,
      valueText: formatDisplayValue(merged[key]),
      isLocal: localSet.has(key),
    }));

    const mode = SORT_MODES[sortModeIndex];
    if (mode === "asc") {
      list.sort((a, b) => a.key.localeCompare(b.key, undefined, { sensitivity: "base" }));
    } else if (mode === "desc") {
      list.sort((a, b) => b.key.localeCompare(a.key, undefined, { sensitivity: "base" }));
    }

    return list;
  }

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

  function render() {
    const mode = SORT_MODES[sortModeIndex];
    sortBtn.textContent = mode === "asc" ? "A-Z" : mode === "desc" ? "Z-A" : "⇅";

    const query = searchInput.value.trim();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);

    const allEntries = getDisplayEntries();
    const filtered = allEntries.filter(({ key, valueText }) => {
      if (!terms.length) return true;
      const haystack = `${key}\n${valueText}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });

    entriesList.innerHTML = "";

    if (filtered.length === 0) {
      emptyState.classList.remove("hidden");
      pagination.classList.add("hidden");
      return;
    }

    emptyState.classList.add("hidden");

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(startIndex, startIndex + PAGE_SIZE);

    if (totalPages > 1) {
      pagination.classList.remove("hidden");
      pageInfo.textContent = `${currentPage} / ${totalPages}`;
      prevPageBtn.disabled = currentPage === 1;
      nextPageBtn.disabled = currentPage === totalPages;
    } else {
      pagination.classList.add("hidden");
    }

    const fragment = document.createDocumentFragment();

    pageItems.forEach(({ key, valueText, isLocal }) => {
      const card = document.createElement("article");
      card.className = "entry-card";
      card.setAttribute("role", "listitem");

      const header = document.createElement("div");
      header.className = "entry-header";

      const title = document.createElement("h2");
      title.className = "entry-key";
      appendHighlightedText(title, key, terms);
      header.appendChild(title);

      if (isLocal) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "entry-remove-btn";
        removeBtn.ariaLabel = `Remove ${key}`;
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", () => {
          delete localEntries[key];
          saveLocalEntries(localEntries);
          render();
        });
        header.appendChild(removeBtn);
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

  function openModal() {
    entryForm.reset();
    formError.classList.add("hidden");
    keyHint.classList.add("hidden");
    modalOverlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    window.setTimeout(() => entryKeyInput.focus(), 20);
  }

  function closeModal() {
    modalOverlay.classList.add("hidden");
    document.body.style.overflow = "";
    addEntryBtn.focus();
  }

  searchInput.addEventListener("input", () => {
    currentPage = 1;
    render();
  });

  prevPageBtn.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  nextPageBtn.addEventListener("click", () => {
    currentPage += 1;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  addEntryBtn.addEventListener("click", openModal);

  sortBtn.addEventListener("click", () => {
    sortModeIndex = (sortModeIndex + 1) % SORT_MODES.length;
    currentPage = 1;
    render();
  });

  closeModalBtn.addEventListener("click", closeModal);
  cancelModalBtn.addEventListener("click", closeModal);

  modalOverlay.addEventListener("click", (event) => {
    if (event.target === modalOverlay) closeModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modalOverlay.classList.contains("hidden")) {
      closeModal();
    }
  });

  entryKeyInput.addEventListener("input", () => {
    const key = entryKeyInput.value.trim();
    const merged = getMergedData();
    if (key && Object.prototype.hasOwnProperty.call(merged, key)) {
      keyHint.textContent = "Key exists; saving will update it.";
      keyHint.classList.remove("hidden");
    } else {
      keyHint.classList.add("hidden");
    }
  });

  entryForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const key = entryKeyInput.value.trim();
    const value = entryValueInput.value.trim();

    if (!key || !value) {
      formError.textContent = "Both key and value are required.";
      formError.classList.remove("hidden");
      return;
    }

    localEntries[key] = value;
    if (saveLocalEntries(localEntries)) {
      currentPage = 1;
      closeModal();
      render();
    }
  });

  exportBtn.addEventListener("click", () => {
    const merged = getMergedData();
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
  });

  manualFileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!isPlainObject(parsed)) throw new Error("Invalid JSON");
      originalData = parsed;
      fileFallbackBanner.classList.add("hidden");
      currentPage = 1;
      render();
    } finally {
      manualFileInput.value = "";
    }
  });

  localEntries = loadLocalEntries();
  loadInitialJson();
})();