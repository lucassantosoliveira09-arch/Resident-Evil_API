
const API_URL = "https://residentevil.fandom.com/pt-br/api.php";

const GRID = document.getElementById("recordsGrid");
const STATUS = document.getElementById("status");
const SEARCH = document.getElementById("searchInput");
const COUNT = document.getElementById("resultCount");
const TITLE = document.getElementById("resultsTitle");
const LOAD_MORE = document.getElementById("loadMore");
const MODAL = document.getElementById("recordModal");
const MODAL_CONTENT = document.getElementById("modalContent");

const categories = {
  all: { label: "ALL ARCHIVE RECORDS", query: "Resident Evil" },
  characters: { label: "PERSONNEL DIRECTORY", query: "Personagens" },
  creatures: { label: "BIO-WEAPON RECORDS", query: "Resident Evil creatures" },
  games: { label: "GAME ARCHIVES", query: "Resident Evil games" },
  viruses: { label: "VIRUS RESEARCH", query: "Resident Evil viruses" },
  organizations: { label: "ORGANIZATION RECORDS", query: "Resident Evil organizations" },
  locations: { label: "LOCATION RECORDS", query: "Resident Evil locations" }
};

let activeCategory = "all";
let currentSearch = "";
let currentOffset = 0;
let currentRequest = 0;
let isLoading = false;
let hasMore = false;
let records = [];
let allCharacters = [];
let debounceTimer;

function setStatus(message, loading = false) {
  STATUS.hidden = false;
  STATUS.textContent = "";

  if (loading) {
    const loader = document.createElement("span");
    loader.className = "loader";
    STATUS.appendChild(loader);
  }

  STATUS.appendChild(document.createTextNode(message));
}

function hideStatus() {
  STATUS.hidden = true;
}

function cleanText(text) {
  const element = document.createElement("div");
  element.innerHTML = text || "";
  return (element.textContent || "").trim();
}

function getImagePlaceholder() {
  return `<div class="image-placeholder">UAC</div>`;
}

async function apiRequest(params) {
  const response = await fetch(`${API_URL}?${new URLSearchParams({
    ...params,
    format: "json",
    origin: "*"
  })}`);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();

  if (data.error) {
    throw new Error(data.error.info || data.error.code || "API error");
  }

  return data;
}


async function findFallbackImage(pageid) {
  try {
    const data = await apiRequest({
      action: "query",
      pageids: String(pageid),
      prop: "images",
      imlimit: "30"
    });

    const page = Object.values(data.query?.pages || {})[0];
    const images = page?.images || [];

    const candidates = images.filter(image => {
      const name = image.title.toLowerCase();

      return /\.(jpg|jpeg|png|webp)$/i.test(name) &&
        !/(logo|icon|symbol|flag|map|banner|cover|screenshot|sprite)/i.test(name);
    });

    if (!candidates.length) return null;

    const titles = candidates
      .slice(0, 15)
      .map(image => image.title)
      .join("|");

    const imageData = await apiRequest({
      action: "query",
      titles,
      prop: "imageinfo",
      iiprop: "url",
      iiurlwidth: "640"
    });

    const files = Object.values(imageData.query?.pages || {});

    const usable = files.find(file =>
      file.imageinfo?.[0]?.thumburl || file.imageinfo?.[0]?.url
    );

    return usable?.imageinfo?.[0]?.thumburl ||
      usable?.imageinfo?.[0]?.url ||
      null;
  } catch (error) {
    console.error("Fallback image error:", error);
    return null;
  }
}




function createCard(record, index) {
  const card = document.createElement("article");
  card.className = "record-card";
  card.tabIndex = 0;

  const imageArea = document.createElement("div");
  imageArea.className = "record-image";

  const showPlaceholder = () => {
    if (imageArea.querySelector("img")) {
      imageArea.querySelector("img").remove();
    }

    if (!imageArea.querySelector(".image-placeholder")) {
      imageArea.insertAdjacentHTML("afterbegin", getImagePlaceholder());
    }
  };

  const loadImage = (url, isFallback = false) => {
    const img = document.createElement("img");
    img.src = url;
    img.alt = record.title;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";

    img.onerror = async () => {
      img.remove();

      if (!isFallback) {
        const fallback = await findFallbackImage(record.pageid);

        if (fallback) {
          loadImage(fallback, true);
          return;
        }
      }

      showPlaceholder();
    };

    img.onload = () => {
      imageArea.querySelector(".image-placeholder")?.remove();
    };

    imageArea.prepend(img);
  };

  if (record.thumbnail?.source) {
    loadImage(record.thumbnail.source);
  } else {
    showPlaceholder();

    findFallbackImage(record.pageid).then(fallback => {
      if (fallback && !imageArea.querySelector("img")) {
        imageArea.querySelector(".image-placeholder")?.remove();
        loadImage(fallback, true);
      }
    });
  }

  const number = document.createElement("span");
  number.className = "record-number";
  number.textContent = `FILE Nº ${String(index + 1).padStart(3, "0")}`;

  const type = document.createElement("span");
  type.className = "record-type";
  type.textContent = activeCategory === "characters"
    ? "PERSONNEL"
    : activeCategory === "all"
      ? "ARCHIVE"
      : activeCategory.toUpperCase();

  imageArea.append(number, type);

  const info = document.createElement("div");
  info.className = "record-info";

  const heading = document.createElement("h3");
  heading.textContent = record.title;

  const description = cleanText(record.extract);

  const paragraph = document.createElement("p");
  paragraph.textContent = description
    ? description.slice(0, 125) + (description.length > 125 ? "..." : "")
    : "No additional information available in this record.";

  const footer = document.createElement("div");
  footer.className = "record-footer";
  footer.innerHTML = "<span>UMBRELLA DATABASE</span><span>VIEW FILE ↗</span>";

  info.append(heading, paragraph, footer);
  card.append(imageArea, info);

  const open = () => openRecord(record);

  card.addEventListener("click", open);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });

  return card;
}


function renderRecords(newRecords, append = false) {
  if (!append) {
    GRID.innerHTML = "";
    records = [];
  }

  newRecords.forEach(record => {
    if (records.some(item => item.pageid === record.pageid)) return;

    records.push(record);
    GRID.appendChild(createCard(record, records.length - 1));
  });

  COUNT.textContent = `${records.length} RECORDS FOUND`;
  LOAD_MORE.hidden = !hasMore;
}

async function loadCharacterDirectory(requestId) {
  setStatus("RETRIEVING PERSONNEL FILES...", true);
  COUNT.textContent = "LOADING PERSONNEL";
  GRID.innerHTML = "";

  const possibleCategories = [
    "Categoria:Personagens",
    "Category:Characters",
    "Category:Personagens"
  ];

  let members = [];
  let lastError = null;

  for (const category of possibleCategories) {
    if (requestId !== currentRequest) return;

    try {
      const data = await apiRequest({
        action: "query",
        list: "categorymembers",
        cmtitle: category,
        cmtype: "page",
        cmlimit: "500"
      });

      members = data.query?.categorymembers || [];

      if (members.length) break;
    } catch (error) {
      lastError = error;
    }
  }

  if (requestId !== currentRequest) return;

  if (!members.length) {
    const searchData = await apiRequest({
      action: "query",
      generator: "search",
      gsrsearch: "incategory:Personagens",
      gsrnamespace: "0",
      gsrlimit: "500"
    });

    members = Object.values(searchData.query?.pages || {});
  }

  if (requestId !== currentRequest) return;

  if (!members.length) {
    throw lastError || new Error("No characters found in the wiki.");
  }

  const ids = members.map(member => member.pageid).filter(Boolean);
  const batches = [];

  for (let i = 0; i < ids.length; i += 50) {
    batches.push(ids.slice(i, i + 50));
  }

  let characters = [];

  for (const batch of batches) {
    if (requestId !== currentRequest) return;

    const data = await apiRequest({
      action: "query",
      pageids: batch.join("|"),
      prop: "extracts|pageimages|info",
      exintro: "1",
      explaintext: "1",
      exsentences: "3",
      piprop: "thumbnail",
      pithumbsize: "640",
      inprop: "url"
    });

    characters = characters.concat(
      Object.values(data.query?.pages || {})
    );
  }

  if (requestId !== currentRequest) return;

  allCharacters = characters
    .filter(character => !character.missing)
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));

  filterCharacterDirectory();
}

function filterCharacterDirectory() {
  const search = currentSearch.trim().toLocaleLowerCase("pt-BR");

  const filtered = allCharacters.filter(character =>
    character.title.toLocaleLowerCase("pt-BR").includes(search)
  );

  GRID.innerHTML = "";
  records = [];

  filtered.forEach((character, index) => {
    records.push(character);
    GRID.appendChild(createCard(character, index));
  });

  COUNT.textContent = `${filtered.length} CHARACTERS FOUND`;
  TITLE.textContent = "PERSONNEL DIRECTORY";
  LOAD_MORE.hidden = true;

  if (filtered.length) {
    hideStatus();
  } else {
    setStatus("NO PERSONNEL FILES MATCH YOUR SEARCH.");
  }
}

function createSearchUrl(query, offset = 0) {
  return new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "0",
    gsrlimit: "24",
    gsroffset: String(offset),
    prop: "extracts|pageimages|info",
    exintro: "1",
    explaintext: "1",
    exsentences: "3",
    piprop: "thumbnail",
    pithumbsize: "640",
    inprop: "url",
    format: "json",
    origin: "*"
  });
}

async function loadRecords(append = false) {
  const requestId = ++currentRequest;
  isLoading = true;

  if (activeCategory === "characters") {
    hasMore = false;
    LOAD_MORE.hidden = true;

    try {
      await loadCharacterDirectory(requestId);
    } catch (error) {
      if (requestId !== currentRequest) return;

      console.error("Personnel directory:", error);
      setStatus(`DIRECTORY ERROR: ${error.message}`);
      COUNT.textContent = "DATABASE UNAVAILABLE";
    } finally {
      if (requestId === currentRequest) {
        isLoading = false;
      }
    }

    return;
  }

  if (!append) {
    currentOffset = 0;
    hasMore = false;
    GRID.innerHTML = "";
    COUNT.textContent = "SEARCHING...";
    setStatus("ACCESSING CLASSIFIED RECORDS...", true);
  } else {
    LOAD_MORE.disabled = true;
    LOAD_MORE.textContent = "LOADING...";
  }

  try {
    let query = categories[activeCategory].query;

    if (currentSearch.trim()) {
      query = activeCategory === "all"
        ? currentSearch.trim()
        : `${currentSearch.trim()} ${query}`;
    }

    const params = createSearchUrl(query, currentOffset);
    const response = await fetch(`${API_URL}?${params}`);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    if (requestId !== currentRequest) return;

    if (data.error) {
      throw new Error(data.error.info || "API error");
    }

    const pages = Object.values(data.query?.pages || {})
      .sort((a, b) => a.index - b.index);

    hasMore = Boolean(data.continue?.gsroffset);
    currentOffset = data.continue?.gsroffset || 0;

    if (!pages.length && !append) {
      setStatus("NO RECORDS FOUND. TRY ANOTHER SEARCH.");
      COUNT.textContent = "0 RECORDS FOUND";
      LOAD_MORE.hidden = true;
      return;
    }

    hideStatus();
    renderRecords(pages, append);
  } catch (error) {
    if (requestId !== currentRequest) return;

    console.error(error);
    setStatus(`CONNECTION ERROR: ${error.message}`);
    COUNT.textContent = "DATABASE UNAVAILABLE";
    LOAD_MORE.hidden = true;
  } finally {
    if (requestId === currentRequest) {
      isLoading = false;
      LOAD_MORE.disabled = false;
      LOAD_MORE.textContent = "LOAD MORE RECORDS ↓";
    }
  }
}

function openRecord(record) {
  const image = record.thumbnail?.source;
  const description = cleanText(record.extract);

  const pageUrl = record.fullurl ||
    `https://residentevil.fandom.com/wiki/${encodeURIComponent(record.title.replace(/ /g, "_"))}`;

  MODAL_CONTENT.innerHTML = "";

  const wrapper = document.createElement("div");
  wrapper.className = "modal-record";

  if (image) {
    const img = document.createElement("img");
    img.className = "modal-record-image";
    img.src = image;
    img.alt = record.title;
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.remove();
    wrapper.appendChild(img);
  } else {
    const placeholder = document.createElement("div");
    placeholder.className = "modal-record-image image-placeholder";
    placeholder.textContent = "UAC";
    wrapper.appendChild(placeholder);
  }

  const content = document.createElement("div");

  const category = document.createElement("span");
  category.className = "modal-category";
  category.textContent = activeCategory === "characters"
    ? "PERSONNEL FILE / CLASSIFIED"
    : "CLASSIFIED ARCHIVE / RECORD DETAILS";

  const title = document.createElement("h2");
  title.textContent = record.title;

  const text = document.createElement("p");
  text.textContent = description || "No description available for this record.";

  const link = document.createElement("a");
  link.className = "modal-link";
  link.href = pageUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "ACCESS COMPLETE WIKI FILE ↗";

  content.append(category, title, text, link);
  wrapper.appendChild(content);
  MODAL_CONTENT.appendChild(wrapper);

  MODAL.classList.add("open");
  document.body.classList.add("modal-open");
}

function closeModal() {
  MODAL.classList.remove("open");
  document.body.classList.remove("modal-open");
}

document.querySelectorAll(".category-button").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".category-button").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    activeCategory = button.dataset.category;
    TITLE.textContent = categories[activeCategory].label;

    currentSearch = SEARCH.value;
    loadRecords();
  });
});

SEARCH.addEventListener("input", () => {
  clearTimeout(debounceTimer);

  debounceTimer = setTimeout(() => {
    currentSearch = SEARCH.value;

    if (activeCategory === "characters" && allCharacters.length) {
      filterCharacterDirectory();
    } else {
      loadRecords();
    }
  }, 350);
});

SEARCH.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    clearTimeout(debounceTimer);
    currentSearch = SEARCH.value;

    if (activeCategory === "characters" && allCharacters.length) {
      filterCharacterDirectory();
    } else {
      loadRecords();
    }
  }
});

LOAD_MORE.addEventListener("click", () => {
  if (hasMore) loadRecords(true);
});

document.getElementById("closeModal").addEventListener("click", closeModal);
document.getElementById("modalBackdrop").addEventListener("click", closeModal);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeModal();
});

loadRecords();
