/* =========================================================
   Mohammad Roozdar — portfolio interactions
   Vanilla JS, no dependencies.
   ========================================================= */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const I18N = window.I18N || { en: {}, fa: {} };
  const PROFILE = "https://github.com/Mohammad-Roozdar";
  const API = "https://api.github.com";
  const USERNAME = "Mohammad-Roozdar";
  const CACHE_KEY = "mr-github-cache-v2";
  const CACHE_TTL = 5 * 60 * 1000;

  const storage = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
  };

  const state = {
    lang: "en",
    theme: "dark",
    menuOpen: false,
    paletteOpen: false,
    loading: false,
    sync: "live",
    data: null,
    events: [],
    repos: [],
    contributionData: [],
    contributionError: false,
    repoQuery: "",
    repoLanguage: "all",
    repoSort: "updated",
    paletteIndex: 0,
    paletteResults: [],
    lastFocus: null
  };

  const FALLBACK = {
    user: { public_repos: 0, followers: 0, following: 0, created_at: "", html_url: PROFILE },
    repos: [],
    events: [],
    languages: {}
  };

  function t(key, vars) {
    const dict = I18N[state.lang] || I18N.en || {};
    let str = dict[key] != null ? dict[key] : (I18N.en[key] != null ? I18N.en[key] : key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.split("{" + k + "}").join(vars[k]);
      });
    }
    return str;
  }

  function escapeHtml(value, quotes) {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
    if (quotes !== false) { map['"'] = "&quot;"; map["'"] = "&#39;"; }
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) { return map[ch] || ch; });
  }

  function icon(name, filled, extraClass) {
    return '<svg class="icon' + (filled ? " icon-fill" : "") + (extraClass ? " " + extraClass : "") + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function locale() {
    return state.lang === "fa" ? "fa-IR" : "en-US";
  }

  function formatNumber(value, pad) {
    const n = Number(value) || 0;
    return new Intl.NumberFormat(locale(), pad ? { minimumIntegerDigits: 2 } : undefined).format(n);
  }

  function formatMonth(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat(locale(), { month: "short", year: "numeric" }).format(new Date(iso));
    } catch (e) { return "—"; }
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    const diff = new Date(iso).getTime() - Date.now();
    const abs = Math.abs(diff);
    if (abs < 60000) return t("common.justNow");
    const units = [
      ["year", 31536000000], ["month", 2592000000], ["week", 604800000],
      ["day", 86400000], ["hour", 3600000], ["minute", 60000]
    ];
    for (let i = 0; i < units.length; i++) {
      const unit = units[i][0];
      const ms = units[i][1];
      if (abs >= ms) {
        const val = Math.round(diff / ms);
        try { return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(val, unit); }
        catch (e) { return String(val) + " " + unit; }
      }
    }
    return t("common.justNow");
  }

  function refreshRelativeTimes() {
    $$("[data-relative]").forEach(function (el) {
      const iso = el.getAttribute("data-relative");
      if (iso) el.textContent = timeAgo(iso);
    });
  }

  function updateClocks() {
    const fmt = new Intl.DateTimeFormat(state.lang === "fa" ? "fa-IR" : "en-GB", {
      timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    });
    const now = new Date();
    $$("[data-clock]").forEach(function (el) { el.textContent = fmt.format(now); });
  }

  function updateYear() {
    const year = new Intl.NumberFormat(locale(), { useGrouping: false }).format(new Date().getFullYear());
    $$("#year").forEach(function (el) { el.textContent = year; });
  }

  function toast(message, type) {
    const wrap = $("#toasts");
    if (!wrap) return;
    while (wrap.children.length >= 3) wrap.removeChild(wrap.firstElementChild);
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " error" : type === "info" ? " info" : "");
    const iconName = type === "error" ? "issue" : type === "info" ? "sparkles" : "check";
    el.innerHTML = '<span class="toast-icon">' + icon(iconName) + "</span><span>" + escapeHtml(message) + "</span>";
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add("is-leaving");
      setTimeout(function () { el.remove(); }, 280);
    }, 3400);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  async function copyAndToast(text, key) {
    const ok = await copyText(text);
    toast(ok ? t(key || "toast.copied") : t("toast.copyFail"), ok ? "success" : "error");
  }

  function applyTheme(theme, persist) {
    state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme;
    if (persist !== false) storage.set("mr-theme", state.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", state.theme === "dark" ? "#06070d" : "#f5f6fb");
    const toggle = $("#themeToggle");
    if (toggle) toggle.setAttribute("aria-pressed", String(state.theme === "light"));
  }

  function toggleTheme() {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  }

  let typeTimer = null;
  let typeGen = 0;
  function startTypewriter() {
    typeGen++;
    const gen = typeGen;
    clearTimeout(typeTimer);
    const el = $("#typewriter");
    if (!el) return;
    const phrases = [t("hero.type1"), t("hero.type2"), t("hero.type3"), t("hero.type4")];
    if (reduceMotion) { el.textContent = phrases[0]; return; }
    let phraseIndex = 0;
    let charIndex = 0;
    let deleting = false;
    el.textContent = "";
    function tick() {
      if (gen !== typeGen) return;
      const phrase = phrases[phraseIndex];
      if (!deleting) {
        charIndex++;
        el.textContent = phrase.slice(0, charIndex);
        if (charIndex >= phrase.length) {
          deleting = true;
          typeTimer = setTimeout(tick, 1900);
          return;
        }
        typeTimer = setTimeout(tick, 52 + Math.random() * 38);
      } else {
        charIndex--;
        el.textContent = phrase.slice(0, charIndex);
        if (charIndex <= 0) {
          deleting = false;
          phraseIndex = (phraseIndex + 1) % phrases.length;
          typeTimer = setTimeout(tick, 320);
          return;
        }
        typeTimer = setTimeout(tick, 26);
      }
    }
    tick();
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === "fa" ? "rtl" : "ltr";
    document.body.classList.toggle("lang-fa", state.lang === "fa");
    document.title = t("meta.title");
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", t("meta.description"));

    $$("[data-i18n]").forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    $$("[data-i18n-html]").forEach(function (el) { el.innerHTML = t(el.dataset.i18nHtml); });
    $$("[data-i18n-placeholder]").forEach(function (el) { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $$("[data-i18n-aria-label]").forEach(function (el) { el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel)); });

    $$("[data-lang-opt]").forEach(function (el) {
      const active = el.dataset.langOpt === state.lang;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", String(active));
    });
    const langToggle = $("#langToggle");
    if (langToggle) langToggle.setAttribute("aria-label", t("a11y.lang"));
    const themeToggle = $("#themeToggle");
    if (themeToggle) themeToggle.setAttribute("aria-label", t("a11y.theme"));
    const menuBtn = $("#menuBtn");
    if (menuBtn) menuBtn.setAttribute("aria-label", t("a11y.menu"));

    startTypewriter();
    updateClocks();
    updateYear();
    if (state.data) {
      renderGithubData(state.data, { animate: false, sync: state.sync || "live" });
    }
    terminalWelcome();
    if (state.contributionData && state.contributionData.length) renderContributionCalendar(state.contributionData);
    else if (state.contributionError) renderContributionCalendar([], 0);
  }

  function setLanguage(lang) {
    state.lang = lang === "fa" ? "fa" : "en";
    storage.set("mr-lang", state.lang);
    applyTranslations();
  }

  function goTo(hash) {
    const el = document.querySelector(hash);
    if (!el) return;
    el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    try { history.replaceState(null, "", hash); } catch (e) {}
  }

  /* ---------- GitHub data ---------- */
  function normalizeEvent(event) {
    if (!event) return null;
    const type = event.type || "Event";
    const repoName = typeof event.repo === "string" ? event.repo : (event.repo && event.repo.name) || USERNAME;
    const repoShort = repoName.split("/")[1] || repoName;
    const base = "https://github.com/" + repoName;
    let url = event.url || base;
    if (type === "ReleaseEvent" && !event.url) url = base + "/releases";
    return {
      type: type,
      repo: repoName,
      repoShort: repoShort,
      at: event.created_at || event.at || new Date().toISOString(),
      url: url,
      ref: event.payload && event.payload.ref_type ? event.payload.ref_type : ""
    };
  }

  function readCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.ts || !parsed.data) return null;
      if (Date.now() - parsed.ts > CACHE_TTL) return null;
      return parsed.data;
    } catch (e) { return null; }
  }

  function writeCache(data) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data })); } catch (e) {}
  }

  async function fetchJson(url) {
    const response = await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store"
    });
    if (!response.ok) throw new Error("GitHub request failed: " + response.status);
    return response.json();
  }

  const LANG_COLORS = {
    PHP: "#777bb3", JavaScript: "#f1e05a", TypeScript: "#3178c6", HTML: "#e34c26",
    CSS: "#563d7c", Shell: "#89e051", Python: "#3572a5", "C++": "#f34b7d",
    Java: "#b07219", YAML: "#cb171e", Vue: "#41b883", Blade: "#f7523f",
    Ruby: "#701516", Go: "#00add8", Rust: "#dea584", Hack: "#878787"
  };
  const LANG_FALLBACK = ["#8b5cf6", "#22d3ee", "#34d399", "#fbbf24", "#fb7185"];

  function formatPercent(ratio) {
    try {
      return new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 0 }).format(ratio);
    } catch (e) { return Math.round(ratio * 100) + "%"; }
  }

  function latestActivityText(events) {
    const first = events && events[0];
    if (!first) return t("common.noActivity");
    if (first.type === "ReleaseEvent") return t("activity.event.release", { repo: first.repoShort });
    if (first.type === "PushEvent") return t("latest.push", { repo: first.repoShort });
    if (first.type === "WatchEvent") return t("latest.watch", { repo: first.repoShort });
    if (first.type === "CreateEvent") return t("latest.create", { ref: first.ref || "repository", repo: first.repoShort });
    return t("latest.other", { repo: first.repoShort });
  }

  function renderLanguages(repos) {
    const summary = $("#langSummary");
    const bar = $("#langBar");
    const legend = $("#langLegend");
    if (!summary || !bar || !legend) return;

    const counts = {};
    (repos || []).forEach(function (repo) {
      if (repo && repo.language) counts[repo.language] = (counts[repo.language] || 0) + 1;
    });

    let entries = Object.keys(counts).map(function (name) {
      return { name: name, count: counts[name] };
    }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });

    if (!entries.length) {
      summary.textContent = t("repos.noLanguages");
      bar.innerHTML = "";
      legend.innerHTML = '<span>' + escapeHtml(t("repos.noLanguages")) + '</span>';
      return;
    }

    const total = entries.reduce(function (sum, entry) { return sum + entry.count; }, 0) || 1;
    const top = entries.slice(0, 5);
    summary.textContent = top.map(function (entry) {
      return entry.name + " " + formatPercent(entry.count / total);
    }).join(" · ");

    bar.innerHTML = top.map(function (entry, index) {
      const color = LANG_COLORS[entry.name] || LANG_FALLBACK[index % LANG_FALLBACK.length];
      const width = (entry.count / total * 100).toFixed(2);
      return '<span style="width:' + width + "%;background:" + color + '" title="' + escapeHtml(entry.name + " " + formatPercent(entry.count / total)) + '"></span>';
    }).join("");

    legend.innerHTML = top.map(function (entry, index) {
      const color = LANG_COLORS[entry.name] || LANG_FALLBACK[index % LANG_FALLBACK.length];
      return '<span><i style="--c:' + color + '"></i>' + escapeHtml(entry.name) + " <b>" + formatPercent(entry.count / total) + "</b></span>";
    }).join("");
  }

  function renderRepositories(repos) {
    const grid = $("#repoGrid");
    const count = $("#repoCount");
    const languageSelect = $("#repoLanguage");
    if (!grid) return;

    const allRepos = Array.isArray(repos) ? repos.slice() : [];
    state.repos = allRepos;

    if (languageSelect) {
      const languages = Array.from(new Set(allRepos.map(function (repo) {
        return repo && repo.language;
      }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b); });
      const current = state.repoLanguage;
      languageSelect.innerHTML =
        '<option value="all">' + escapeHtml(t("repos.languageAll")) + '</option>' +
        languages.map(function (language) {
          return '<option value="' + escapeHtml(language) + '">' + escapeHtml(language) + '</option>';
        }).join("");
      if (current !== "all" && languages.indexOf(current) === -1) state.repoLanguage = "all";
      languageSelect.value = state.repoLanguage;
    }

    const query = String(state.repoQuery || "").trim().toLowerCase();
    let filtered = allRepos.filter(function (repo) {
      const haystack = [
        repo.name, repo.description, repo.language,
        Array.isArray(repo.topics) ? repo.topics.join(" ") : ""
      ].join(" ").toLowerCase();
      const matchesQuery = !query || haystack.indexOf(query) !== -1;
      const matchesLanguage = state.repoLanguage === "all" || repo.language === state.repoLanguage;
      return matchesQuery && matchesLanguage;
    });

    if (state.repoSort === "stars") {
      filtered.sort(function (a, b) {
        return (Number(b.stargazers_count) || 0) - (Number(a.stargazers_count) || 0) ||
          new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
      });
    } else if (state.repoSort === "name") {
      filtered.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || "")); });
    } else {
      filtered.sort(function (a, b) {
        return new Date(b.updated_at || b.pushed_at || 0).getTime() -
          new Date(a.updated_at || a.pushed_at || 0).getTime();
      });
    }

    if (count) {
      count.textContent = t("repos.count", { shown: formatNumber(filtered.length), total: formatNumber(allRepos.length) });
    }

    if (!allRepos.length) {
      grid.innerHTML = '<div class="repo-empty">' + escapeHtml(t("repos.emptyApi")) + '</div>';
      return;
    }
    if (!filtered.length) {
      grid.innerHTML = '<div class="repo-empty">' + escapeHtml(t("repos.emptyFilter")) + '</div>';
      return;
    }

    grid.innerHTML = filtered.map(function (repo) {
      const name = escapeHtml(repo.name || "Untitled repository");
      const description = escapeHtml(repo.description || t("repos.noDescription"));
      const language = repo.language ? escapeHtml(repo.language) : escapeHtml(t("repos.noLanguage"));
      const color = LANG_COLORS[repo.language] || "#8b5cf6";
      const url = /^https:\/\/github\.com\//i.test(repo.html_url || "") ? repo.html_url : PROFILE;
      const topics = Array.isArray(repo.topics) ? repo.topics.slice(0, 3) : [];
      const updated = repo.updated_at || repo.pushed_at || "";
      const forkLabel = repo.fork ? '<span class="repo-fork-label">' + escapeHtml(t("repos.fork")) + '</span>' : "";
      const topicHtml = topics.map(function (topic) {
        return '<span class="repo-topic">' + escapeHtml(topic) + '</span>';
      }).join("");

      return '<article class="repo-card spotlight reveal">' +
        '<div class="repo-card-top"><span class="repo-card-mark">' + icon("code") + '</span><span class="repo-public">' + escapeHtml(t("repos.public")) + '</span>' + forkLabel + '</div>' +
        '<h3><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener">' + name + '</a></h3>' +
        '<p class="repo-description">' + description + '</p>' +
        (topicHtml ? '<div class="repo-topics">' + topicHtml + '</div>' : '<div class="repo-topics repo-topics-empty"></div>') +
        '<div class="repo-card-meta">' +
          '<span class="repo-language"><i style="--repo-language:' + color + '"></i>' + language + '</span>' +
          '<span title="' + escapeHtml(t("repos.stars")) + '">' + icon("star", true) + formatNumber(repo.stargazers_count || 0) + '</span>' +
          '<span title="' + escapeHtml(t("repos.forks")) + '">' + icon("fork") + formatNumber(repo.forks_count || 0) + '</span>' +
        '</div>' +
        '<div class="repo-card-bottom"><span>' + escapeHtml(t("repos.updated")) + ' <time data-relative="' + escapeHtml(updated) + '">' + escapeHtml(updated ? timeAgo(updated) : "—") + '</time></span>' +
        '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener">' + escapeHtml(t("repos.open")) + ' ' + icon("arrow-up-right") + '</a></div>' +
      '</article>';
    }).join("");

    initSpotlightForNewCards();
    $$(".repo-card.reveal:not(.is-visible)").forEach(function (card) {
      card.classList.add("is-visible");
    });
  }

  function renderFeaturedProjects(repos) {
    const grid = $("#featuredGrid");
    if (!grid) return;
    const selected = (Array.isArray(repos) ? repos : []).slice().sort(function (a, b) {
      const stars = (Number(b.stargazers_count) || 0) - (Number(a.stargazers_count) || 0);
      if (stars) return stars;
      return new Date(b.pushed_at || b.updated_at || 0).getTime() - new Date(a.pushed_at || a.updated_at || 0).getTime();
    }).slice(0, 3);
    if (!selected.length) {
      grid.innerHTML = '<div class="featured-placeholder">' + escapeHtml(t("featured.empty")) + '</div>';
      return;
    }
    grid.innerHTML = selected.map(function (repo, index) {
      const url = /^https:\/\/github\.com\//i.test(repo.html_url || "") ? repo.html_url : PROFILE;
      const name = escapeHtml(repo.name || "Repository");
      const description = escapeHtml(repo.description || t("repos.noDescription"));
      const language = escapeHtml(repo.language || t("repos.noLanguage"));
      const languageColor = LANG_COLORS[repo.language] || LANG_FALLBACK[index % LANG_FALLBACK.length];
      const updated = repo.pushed_at || repo.updated_at || "";
      return '<article class="featured-card spotlight">' +
        '<div class="featured-card-top"><span>' + icon("layers") + ' ' + escapeHtml(t("featured.eyebrow")) + '</span><span>#0' + (index + 1) + '</span></div>' +
        '<h3>' + name + '</h3><p>' + description + '</p>' +
        '<div class="featured-card-meta"><span><i style="width:7px;height:7px;border-radius:50%;background:' + languageColor + '"></i>' + language + '</span><span>' + icon("star", true) + formatNumber(repo.stargazers_count || 0) + ' ' + escapeHtml(t("featured.stars")) + '</span><span>' + icon("fork") + formatNumber(repo.forks_count || 0) + '</span></div>' +
        '<div class="featured-card-bottom"><span>' + escapeHtml(t("featured.updated")) + ' ' + escapeHtml(updated ? timeAgo(updated) : "—") + '</span><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener">' + escapeHtml(t("featured.open")) + ' ' + icon("arrow-up-right") + '</a></div>' +
        '</article>';
    }).join("");
    initSpotlightForNewCards();
  }

  function renderDeveloperTimeline(events, repos) {
    const list = $("#timelineList");
    if (!list) return;
    const items = [];
    (events || []).forEach(function (event) {
      items.push({ type: event.type, repo: event.repoShort || event.repo, repoFull: event.repo, at: event.at, url: event.url, ref: event.ref || "" });
    });
    (repos || []).forEach(function (repo) {
      if (repo.created_at) {
        const duplicateCreate = items.some(function (item) {
          return item.repoFull === repo.full_name && item.type === "CreateEvent";
        });
        if (!duplicateCreate) items.push({ type: "RepositoryCreated", repo: repo.name, repoFull: repo.full_name, at: repo.created_at, url: repo.html_url });
      }
      if (repo.pushed_at) {
        const recentPush = items.some(function (item) {
          if (item.repoFull !== repo.full_name || item.type !== "PushEvent") return false;
          return Math.abs(new Date(item.at).getTime() - new Date(repo.pushed_at).getTime()) < 36 * 60 * 60 * 1000;
        });
        if (!recentPush) items.push({ type: "RepositoryUpdated", repo: repo.name, repoFull: repo.full_name, at: repo.pushed_at, url: repo.html_url });
      }
    });
    const seen = new Set();
    const unique = items.filter(function (item) {
      const day = String(item.at || "").slice(0, 10);
      const key = [item.type, item.repoFull, day].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort(function (a, b) { return new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime(); }).slice(0, 12);
    if (!unique.length) {
      list.innerHTML = '<div class="activity-empty">' + escapeHtml(t("activity.empty")) + '</div>';
      return;
    }
    list.innerHTML = unique.map(function (item) {
      let label = t("activity.event.other", { repo: item.repo || "GitHub" });
      let iconName = "code";
      let iconClass = "";
      if (item.type === "PushEvent") { label = t("activity.event.push", { repo: item.repo }); iconName = "commit"; iconClass = "push"; }
      else if (item.type === "ReleaseEvent") { label = t("activity.event.release", { repo: item.repo }); iconName = "tag"; iconClass = "release"; }
      else if (item.type === "WatchEvent") { label = t("activity.event.watch", { repo: item.repo }); iconName = "star"; iconClass = "watch"; }
      else if (item.type === "CreateEvent") { label = t("activity.event.create", { repo: item.repo, ref: item.ref || "repository" }); iconName = "sparkles"; }
      else if (item.type === "RepositoryCreated") { label = t("timeline.repoCreated", { repo: item.repo }); iconName = "layers"; }
      else if (item.type === "RepositoryUpdated") { label = t("timeline.repoUpdated", { repo: item.repo }); iconName = "commit"; iconClass = "push"; }
      const href = /^https:\/\/github\.com\//i.test(item.url || "") ? item.url : PROFILE;
      return '<a class="activity-item" href="' + escapeHtml(href) + '" target="_blank" rel="noopener">' +
        '<span class="activity-icon ' + iconClass + '">' + icon(iconName, item.type === "WatchEvent") + '</span>' +
        '<span class="activity-body"><strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(item.repoFull || item.repo || "GitHub") + ' · <time datetime="' + escapeHtml(item.at) + '" data-relative="' + escapeHtml(item.at) + '">' + escapeHtml(timeAgo(item.at)) + '</time></span></span>' +
        icon("arrow-up-right", false, "activity-arrow") + '</a>';
    }).join("");
  }

  function contributionLevel(count) {
    const value = Number(count) || 0;
    if (value <= 0) return 0;
    if (value <= 2) return 1;
    if (value <= 5) return 2;
    if (value <= 9) return 3;
    return 4;
  }

  function renderContributionCalendar(items, totalValue) {
    const grid = $("#contributionGrid");
    const months = $("#contributionMonths");
    const total = $("#contributionTotal");
    const status = $("#contributionStatus");
    if (!grid) return;
    const data = (Array.isArray(items) ? items : []).slice(-371);
    if (!data.length) {
      grid.innerHTML = '<div class="contribution-placeholder">' + escapeHtml(t("contrib.error")) + '</div>';
      if (total) total.textContent = "—";
      if (status) status.textContent = t("contrib.error");
      return;
    }
    const firstDate = new Date(data[0].date + "T00:00:00Z");
    const offset = (firstDate.getUTCDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push('<span class="contribution-cell is-empty" aria-hidden="true"></span>');
    data.forEach(function (day) {
      const count = Number(day.count) || 0;
      const level = Number.isFinite(Number(day.level)) ? Math.max(0, Math.min(4, Number(day.level))) : contributionLevel(count);
      const label = t("contrib.cellLabel", { date: day.date, count: formatNumber(count) });
      cells.push('<span class="contribution-cell" data-level="' + level + '" title="' + escapeHtml(label) + '" aria-label="' + escapeHtml(label) + '"></span>');
    });
    grid.innerHTML = cells.join("");
    const sum = typeof totalValue === "number" ? totalValue : data.reduce(function (acc, day) { return acc + (Number(day.count) || 0); }, 0);
    if (total) total.textContent = formatNumber(sum);
    if (status) status.textContent = t("contrib.source");
    if (months) {
      const monthLabels = [];
      let lastMonth = "";
      data.forEach(function (day, index) {
        const date = new Date(day.date + "T00:00:00Z");
        const monthKey = day.date.slice(0, 7);
        if (monthKey !== lastMonth) {
          const label = new Intl.DateTimeFormat(locale(), { month: "short" }).format(date);
          monthLabels.push({ index: index + offset, label: label });
          lastMonth = monthKey;
        }
      });
      const totalWeeks = Math.ceil((data.length + offset) / 7);
      months.style.gridTemplateColumns = "repeat(" + totalWeeks + ", 11px)";
      months.innerHTML = Array.from({ length: totalWeeks }, function (_, week) {
        const label = monthLabels.find(function (item) { return Math.floor(item.index / 7) === week; });
        return '<span>' + (label ? escapeHtml(label.label) : "") + '</span>';
      }).join("");
    }
  }

  async function loadContributionCalendar(force) {
    const cacheKey = "mr-contributions-v1";
    if (!force) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
        if (cached && Date.now() - cached.ts < 60 * 60 * 1000 && Array.isArray(cached.data)) {
          state.contributionData = cached.data;
          state.contributionError = false;
          renderContributionCalendar(cached.data, cached.total);
          return;
        }
      } catch (e) {}
    }
    const grid = $("#contributionGrid");
    if (grid && !grid.dataset.loaded) grid.innerHTML = '<div class="contribution-placeholder">' + escapeHtml(t("contrib.loading")) + '</div>';
    try {
      const response = await fetch("https://github-contributions-api.jogruber.de/v4/" + USERNAME + "?y=last", { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("Contribution API responded with " + response.status);
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.contributions)) throw new Error("Invalid contribution response");
      const values = payload.contributions;
      state.contributionData = values;
      state.contributionError = false;
      const total = values.reduce(function (sum, day) { return sum + (Number(day.count) || 0); }, 0);
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: values, total: total })); } catch (e) {}
      if (grid) grid.dataset.loaded = "true";
      renderContributionCalendar(values, total);
    } catch (error) {
      state.contributionError = true;
      if (grid) grid.dataset.loaded = "error";
      renderContributionCalendar([], 0);
    }
  }

  function terminalWrite(text, kind) {
    const output = $("#terminalOutput");
    if (!output) return;
    const line = document.createElement("div");
    line.className = "terminal-line" + (kind ? " " + kind : "");
    line.textContent = String(text);
    output.appendChild(line);
    while (output.children.length > 45) output.removeChild(output.firstElementChild);
    output.scrollTop = output.scrollHeight;
  }

  function terminalWelcome() {
    const output = $("#terminalOutput");
    if (!output) return;
    output.innerHTML = "";
    terminalWrite(t("terminal.welcome1"), "success");
    terminalWrite(t("terminal.welcome2"), "muted");
  }

  function executeTerminalCommand(raw) {
    const command = String(raw || "").trim();
    if (!command) return;
    terminalWrite("mohammad@portfolio:~$ " + command, "command");
    const parts = command.toLowerCase().split(/\s+/);
    const action = parts[0];
    const repos = state.repos || [];
    const data = state.data || FALLBACK;
    const user = data.user || FALLBACK.user;
    if (action === "clear") { terminalWelcome(); return; }
    if (action === "help") {
      terminalWrite(t("terminal.help"), "success");
      terminalWrite(t("terminal.helpList"), "muted");
    } else if (action === "whoami") {
      terminalWrite(t("terminal.whoami"), "success");
    } else if (action === "about") {
      terminalWrite(t("terminal.about"));
    } else if (action === "projects") {
      terminalWrite(t("terminal.projects"), "success");
      const ordered = repos.slice().sort(function (a, b) { return (Number(b.stargazers_count) || 0) - (Number(a.stargazers_count) || 0); }).slice(0, 10);
      if (!ordered.length) terminalWrite(t("terminal.noProjects"), "muted");
      ordered.forEach(function (repo) { terminalWrite("• " + repo.name + "  ★ " + (repo.stargazers_count || 0)); });
    } else if (action === "stats") {
      terminalWrite(t("terminal.stats"), "success");
      terminalWrite("Repositories: " + repos.length + " | Stars: " + repos.reduce(function (sum, r) { return sum + (Number(r.stargazers_count) || 0); }, 0) + " | Followers: " + (user.followers || 0) + " | Forks: " + repos.reduce(function (sum, r) { return sum + (Number(r.forks_count) || 0); }, 0));
    } else if (action === "languages") {
      const langs = Array.from(new Set(repos.map(function (repo) { return repo.language; }).filter(Boolean))).sort();
      terminalWrite(t("terminal.languages"), "success");
      terminalWrite(langs.length ? langs.join(" · ") : t("repos.noLanguages"));
    } else if (action === "contact") {
      terminalWrite(t("terminal.contact"), "success");
    } else {
      terminalWrite(t("terminal.unknown"), "error");
    }
  }

  function initTerminal() {
    const form = $("#terminalForm");
    const input = $("#terminalInput");
    if (!form || !input || form.dataset.ready) return;
    form.dataset.ready = "true";
    terminalWelcome();
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const command = input.value;
      input.value = "";
      executeTerminalCommand(command);
    });
  }

  function initPageLoader() {
    const loader = $("#pageLoader");
    if (!loader) return;
    let hidden = false;
    function hide() {
      if (hidden) return;
      hidden = true;
      loader.classList.add("is-hidden");
      document.body.classList.add("page-ready");
      setTimeout(function () { loader.remove(); }, 650);
    }
    window.addEventListener("load", hide, { once: true });
    setTimeout(hide, 2600);
    if (document.readyState === "complete") setTimeout(hide, 120);
    window.addEventListener("pageshow", function (event) { if (event.persisted) hide(); });
  }

  function initSpotlightForNewCards() {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    $$(".repo-card.spotlight:not([data-spotlight-ready]), .featured-card.spotlight:not([data-spotlight-ready])").forEach(function (card) {
      card.dataset.spotlightReady = "true";
      card.addEventListener("pointermove", function (event) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", ((event.clientX - rect.left) / rect.width * 100).toFixed(1) + "%");
        card.style.setProperty("--my", ((event.clientY - rect.top) / rect.height * 100).toFixed(1) + "%");
      });
    });
  }

  function renderActivity(events) {
    const list = $("#activityList");
    if (!list) return;
    const items = (events || state.events || []).slice(0, 6);
    if (!items.length) {
      list.innerHTML = '<div class="activity-empty">' + escapeHtml(t("activity.empty")) + "</div>";
      return;
    }

    list.innerHTML = items.map(function (event) {
      let key = "other";
      let iconName = "code";
      let iconClass = "";
      let filled = false;
      if (event.type === "ReleaseEvent") { key = "release"; iconName = "tag"; iconClass = "release"; }
      else if (event.type === "PushEvent") { key = "push"; iconName = "commit"; iconClass = "push"; }
      else if (event.type === "WatchEvent") { key = "watch"; iconName = "star"; iconClass = "watch"; filled = true; }
      else if (event.type === "CreateEvent") { key = "create"; iconName = "sparkles"; }

      const label = t("activity.event." + key, { repo: event.repoShort, ref: event.ref || "repository" });
      return '<a class="activity-item" href="' + escapeHtml(event.url || PROFILE) + '" target="_blank" rel="noopener">' +
        '<span class="activity-icon ' + iconClass + '">' + icon(iconName, filled) + "</span>" +
        '<span class="activity-body"><strong>' + escapeHtml(label) + "</strong><span>" +
        escapeHtml(event.repo) + ' · <time datetime="' + escapeHtml(event.at) + '" data-relative="' + escapeHtml(event.at) + '">' +
        escapeHtml(timeAgo(event.at)) + "</time></span></span>" +
        icon("arrow-up-right", false, "activity-arrow") +
        "</a>";
    }).join("");
  }

  function animateCounter(el, target) {
    if (el._counterFrame) cancelAnimationFrame(el._counterFrame);
    if (reduceMotion) {
      el.textContent = formatNumber(target, true);
      return;
    }
    const duration = 850;
    const started = performance.now();
    function frame(now) {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = formatNumber(Math.round(target * eased), true);
      if (progress < 1) el._counterFrame = requestAnimationFrame(frame);
    }
    el._counterFrame = requestAnimationFrame(frame);
  }

  function renderGithubData(data, options) {
    const opts = options || {};
    const d = data || FALLBACK;
    state.data = d;

    const user = d.user || FALLBACK.user;
    const repos = Array.isArray(d.repos) ? d.repos : [];
    const events = (Array.isArray(d.events) ? d.events : [])
      .map(normalizeEvent)
      .filter(Boolean)
      .sort(function (a, b) { return new Date(b.at).getTime() - new Date(a.at).getTime(); });
    state.events = events;
    state.repos = repos;

    const stars = repos.reduce(function (sum, item) { return sum + (Number(item.stargazers_count) || 0); }, 0);
    const languagesCount = new Set(repos.map(function (item) { return item.language; }).filter(Boolean)).size;
    const latestRepo = repos.slice().sort(function (a, b) {
      return new Date(b.updated_at || b.pushed_at || 0).getTime() - new Date(a.updated_at || a.pushed_at || 0).getTime();
    })[0];
    const updated = latestRepo ? (latestRepo.updated_at || latestRepo.pushed_at || "") : "";
    const stats = {
      repos: repos.length,
      stars: stars,
      followers: user.followers || 0,
      following: user.following || 0,
      gists: user.public_gists || 0,
      forks: repos.reduce(function (sum, item) { return sum + (Number(item.forks_count) || 0); }, 0),
      issues: repos.reduce(function (sum, item) { return sum + (Number(item.open_issues_count) || 0); }, 0),
      languagesCount: languagesCount,
      joined: user.created_at ? formatMonth(user.created_at) : "—",
      updated: updated,
      latestActivity: latestActivityText(events)
    };

    $$("[data-live-stat]").forEach(function (el) {
      const key = el.getAttribute("data-live-stat");
      if (Object.prototype.hasOwnProperty.call(stats, key)) el.textContent = formatNumber(stats[key]);
    });

    $$("[data-gh]").forEach(function (el) {
      const key = el.getAttribute("data-gh");
      if (!Object.prototype.hasOwnProperty.call(stats, key)) return;
      if (key === "updated") {
        if (updated) {
          el.setAttribute("data-relative", updated);
          el.textContent = timeAgo(updated);
        } else {
          el.removeAttribute("data-relative");
          el.textContent = "—";
        }
        return;
      }
      if (key === "latestActivity") {
        el.textContent = stats.latestActivity;
        return;
      }
      if (el.hasAttribute("data-counter")) {
        el.dataset.counterTarget = String(stats[key]);
        if (!opts.animate) el.textContent = formatNumber(stats[key], true);
      } else {
        el.textContent = typeof stats[key] === "number" ? formatNumber(stats[key]) : stats[key];
      }
    });

    $$("[data-counter]").forEach(function (el) {
      const target = Number(el.dataset.counterTarget || 0);
      if (opts.animate) animateCounter(el, target);
      else el.textContent = formatNumber(target, true);
    });

    renderLanguages(repos);
    renderRepositories(repos);
    renderFeaturedProjects(repos);
    renderDeveloperTimeline(events, repos);
    refreshRelativeTimes();

    $$("[data-profile-link]").forEach(function (link) {
      link.href = user.html_url || PROFILE;
    });

    const sync = opts.sync || state.sync || "live";
    state.sync = sync;
    const syncLabel = t(sync === "live" ? "common.live" : sync === "cached" ? "common.cached" : "common.snapshot");
    $$("[data-sync-state]").forEach(function (el) {
      el.classList.toggle("is-offline", sync === "snapshot");
      el.classList.toggle("is-cached", sync === "cached");
    });
    $$("[data-sync-label]").forEach(function (el) { el.textContent = syncLabel; });
  }

  async function fetchAllPublicRepos() {
    const repos = [];
    const perPage = 100;
    for (let page = 1; ; page++) {
      const batch = await fetchJson(API + "/users/" + USERNAME + "/repos?type=owner&per_page=" + perPage + "&sort=updated&direction=desc&page=" + page);
      if (!Array.isArray(batch)) throw new Error("Unexpected GitHub repositories response");
      repos.push.apply(repos, batch);
      if (batch.length < perPage) break;
    }
    return repos;
  }

  async function loadGithub(force) {
    if (state.loading) return;

    if (!force) {
      const cached = readCache();
      if (cached) {
        renderGithubData(cached, { sync: "cached", animate: true });
        return;
      }
    }

    state.loading = true;
    const refreshBtn = $("#refreshActivity");
    if (refreshBtn) refreshBtn.classList.add("is-spinning");

    try {
      const results = await Promise.allSettled([
        fetchJson(API + "/users/" + USERNAME),
        fetchJson(API + "/users/" + USERNAME + "/events/public?per_page=30")
      ]);

      const userResult = results[0];
      const eventsResult = results[1];
      let repos = [];
      let reposOk = false;
      try {
        repos = await fetchAllPublicRepos();
        reposOk = true;
      } catch (repoError) {
        reposOk = false;
      }

      const coreOk = userResult.status === "fulfilled" && reposOk;
      const prior = state.data || readCache() || FALLBACK;
      const data = {
        user: userResult.status === "fulfilled" ? userResult.value : (prior.user || FALLBACK.user),
        repos: reposOk ? repos : (Array.isArray(prior.repos) ? prior.repos : []),
        events: eventsResult.status === "fulfilled" && Array.isArray(eventsResult.value) ? eventsResult.value : (prior.events || [])
      };
      const sync = coreOk && eventsResult.status === "fulfilled" ? "live" : coreOk ? "cached" : "snapshot";

      if (coreOk) writeCache(data);
      renderGithubData(data, { sync: sync, animate: true });

      if (sync === "live") {
        if (force) toast(t("toast.refreshed"), "success");
      } else {
        toast(t("toast.githubError"), "info");
      }
    } catch (error) {
      renderGithubData(state.data || FALLBACK, { sync: "snapshot", animate: true });
      toast(t("toast.githubError"), "info");
    } finally {
      state.loading = false;
      if (refreshBtn) refreshBtn.classList.remove("is-spinning");
    }
  }

  function initRepoControls() {
    const search = $("#repoSearch");
    const language = $("#repoLanguage");
    const sort = $("#repoSort");

    if (search) search.addEventListener("input", function () {
      state.repoQuery = search.value;
      renderRepositories(state.repos || []);
    });
    if (language) language.addEventListener("change", function () {
      state.repoLanguage = language.value;
      renderRepositories(state.repos || []);
    });
    if (sort) sort.addEventListener("change", function () {
      state.repoSort = sort.value;
      renderRepositories(state.repos || []);
    });
  }

  /* ---------- command palette ---------- */
  function paletteCommands() {
    return [
      { id: "about", group: "nav", label: t("palette.about"), icon: "layers", hint: "#about", run: function () { goTo("#about"); } },
      { id: "work", group: "nav", label: t("palette.work"), icon: "code", hint: "#work", run: function () { goTo("#work"); } },
      { id: "contributions", group: "nav", label: t("palette.contributions"), icon: "calendar", hint: "#contributions", run: function () { goTo("#contributions"); } },
      { id: "terminal", group: "nav", label: t("palette.terminal"), icon: "terminal", hint: "#terminal", run: function () { goTo("#terminal"); const input = $("#terminalInput"); if (input) input.focus(); } },
      { id: "activity", group: "nav", label: t("palette.activity"), icon: "commit", hint: "#timeline", run: function () { goTo("#timeline"); } },
      { id: "contact", group: "nav", label: t("palette.contact"), icon: "arrow-up-right", hint: "#contact", run: function () { goTo("#contact"); } },
      { id: "theme", group: "actions", label: t("palette.theme"), icon: state.theme === "dark" ? "sun" : "moon", hint: state.theme === "dark" ? "☀" : "☾", run: toggleTheme },
      { id: "lang", group: "actions", label: t("palette.lang"), icon: "sparkles", hint: state.lang === "en" ? "فا" : "EN", run: function () { setLanguage(state.lang === "en" ? "fa" : "en"); } },
      { id: "github", group: "actions", label: t("palette.github"), icon: "github", filled: true, hint: "↗", run: function () { window.open(PROFILE, "_blank", "noopener"); } },
      { id: "copyProfile", group: "actions", label: t("palette.copyProfile"), icon: "copy", hint: "", run: function () { copyAndToast(PROFILE, "toast.profileCopied"); } },
      { id: "repositories", group: "actions", label: t("palette.repositories"), icon: "code", hint: "↗", run: function () { window.open(PROFILE + "?tab=repositories", "_blank", "noopener"); } }
    ];
  }

  function renderPalette(query) {
    const list = $("#paletteList");
    if (!list) return;
    const commands = paletteCommands();
    const term = String(query || "").trim().toLowerCase();
    const filtered = term ? commands.filter(function (command) {
      return (command.label + " " + command.id + " " + (command.hint || "")).toLowerCase().indexOf(term) !== -1;
    }) : commands;

    state.paletteResults = filtered;
    if (!filtered.length) {
      state.paletteIndex = -1;
      list.innerHTML = '<div class="palette-empty">' + escapeHtml(t("palette.empty")) + "</div>";
      return;
    }
    if (state.paletteIndex < 0 || state.paletteIndex >= filtered.length) state.paletteIndex = 0;

    let html = "";
    ["nav", "actions"].forEach(function (group) {
      const groupItems = filtered.filter(function (command) { return command.group === group; });
      if (!groupItems.length) return;
      html += '<div class="palette-group-label">' + escapeHtml(t(group === "nav" ? "palette.nav" : "palette.actions")) + "</div>";
      groupItems.forEach(function (command) {
        const index = filtered.indexOf(command);
        const active = index === state.paletteIndex;
        html += '<button class="palette-item' + (active ? " is-active" : "") + '" type="button" role="option" aria-selected="' + active + '" data-palette-index="' + index + '">' +
          '<span class="palette-item-icon">' + icon(command.icon, command.filled) + "</span>" +
          '<span class="palette-item-text">' + escapeHtml(command.label) + "</span>" +
          (command.hint ? '<span class="palette-item-hint">' + escapeHtml(command.hint) + "</span>" : "") +
          "</button>";
      });
    });
    list.innerHTML = html;
  }

  function updatePaletteActive() {
    const list = $("#paletteList");
    if (!list) return;
    $$(".palette-item", list).forEach(function (item) {
      const active = Number(item.dataset.paletteIndex) === state.paletteIndex;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
      if (active) item.scrollIntoView({ block: "nearest" });
    });
  }

  function movePalette(delta) {
    const total = state.paletteResults.length;
    if (!total) return;
    state.paletteIndex = (state.paletteIndex + delta + total) % total;
    updatePaletteActive();
  }

  function runPalette(index) {
    const command = state.paletteResults[index];
    if (!command) return;
    closePalette();
    command.run();
  }

  function openPalette() {
    if (state.paletteOpen) {
      const currentInput = $("#paletteInput");
      if (currentInput) currentInput.focus();
      return;
    }
    closeMenu(false);
    const overlay = $("#paletteOverlay");
    if (!overlay) return;

    state.lastFocus = document.activeElement;
    state.paletteOpen = true;
    state.paletteIndex = 0;
    overlay.hidden = false;
    document.body.classList.add("no-scroll");
    const input = $("#paletteInput");
    if (input) {
      input.value = "";
      renderPalette("");
      setTimeout(function () { input.focus(); }, 30);
    } else {
      renderPalette("");
    }
  }

  function closePalette() {
    if (!state.paletteOpen) return;
    const overlay = $("#paletteOverlay");
    state.paletteOpen = false;
    if (overlay) overlay.hidden = true;
    if (!state.menuOpen) document.body.classList.remove("no-scroll");
    const previous = state.lastFocus;
    state.lastFocus = null;
    if (previous && previous !== document.body && typeof previous.focus === "function") {
      setTimeout(function () { previous.focus(); }, 0);
    }
  }

  function paletteKeydown(event) {
    if (event.key === "Escape") { event.preventDefault(); closePalette(); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); movePalette(1); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); movePalette(-1); return; }
    if (event.key === "Enter") { event.preventDefault(); runPalette(state.paletteIndex); return; }
    if (event.key === "Tab") {
      const overlay = $("#paletteOverlay");
      if (!overlay) return;
      const focusables = $$('input, button', overlay).filter(function (el) { return !el.disabled; });
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  /* ---------- mobile menu ---------- */
  function openMenu() {
    if (state.menuOpen) return;
    closePalette();
    const menu = $("#mobileMenu");
    const button = $("#menuBtn");
    state.menuOpen = true;
    if (menu) {
      menu.classList.add("is-open");
      menu.setAttribute("aria-hidden", "false");
      menu.removeAttribute("inert");
      menu.inert = false;
    }
    if (button) button.setAttribute("aria-expanded", "true");
    document.body.classList.add("no-scroll");
    setTimeout(function () {
      const firstLink = menu && menu.querySelector("a, button");
      if (firstLink) firstLink.focus();
    }, 70);
  }

  function closeMenu(returnFocus) {
    if (!state.menuOpen) return;
    const menu = $("#mobileMenu");
    const button = $("#menuBtn");
    state.menuOpen = false;
    if (menu) {
      menu.classList.remove("is-open");
      menu.setAttribute("aria-hidden", "true");
      menu.setAttribute("inert", "");
      menu.inert = true;
    }
    if (button) {
      button.setAttribute("aria-expanded", "false");
      if (returnFocus) button.focus();
    }
    if (!state.paletteOpen) document.body.classList.remove("no-scroll");
  }

  /* ---------- theme / language boot ---------- */
  function initTheme() {
    const stored = storage.get("mr-theme");
    applyTheme(stored === "light" ? "light" : "dark", false);
  }

  function initLanguage() {
    const stored = storage.get("mr-lang");
    state.lang = stored === "fa" ? "fa" : "en";
    applyTranslations();
  }

  /* ---------- scroll, reveal, motion ---------- */
  function initScroll() {
    const header = $("#siteHeader");
    const bar = $("#scrollBar");
    const sections = ["about", "work", "contributions", "terminal", "timeline", "contact"].map(function (id) {
      return document.getElementById(id);
    }).filter(Boolean);
    const navLinks = $$(".nav a[data-nav]");
    let ticking = false;

    function update() {
      const y = window.scrollY || window.pageYOffset;
      if (header) header.classList.toggle("is-scrolled", y > 8);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, y / max) : 0) + ")";
      const probe = y + window.innerHeight * 0.32;
      let current = "";
      sections.forEach(function (section) { if (section.offsetTop <= probe) current = section.id; });
      navLinks.forEach(function (link) { link.classList.toggle("is-active", link.dataset.nav === current); });
      ticking = false;
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  function initReveal() {
    const elements = $$(".reveal");
    if (reduceMotion || !("IntersectionObserver" in window)) {
      elements.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    elements.forEach(function (el) { observer.observe(el); });
  }

  function initTilt() {
    if (!window.matchMedia("(pointer: fine)").matches || reduceMotion) return;
    $$("[data-tilt]").forEach(function (card) {
      let frame = null;
      card.addEventListener("pointermove", function (event) {
        const rect = card.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        if (frame) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function () {
          card.style.transform = "perspective(1000px) rotateX(" + (-y * 6).toFixed(2) + "deg) rotateY(" + (x * 8).toFixed(2) + "deg)";
        });
      });
      card.addEventListener("pointerleave", function () {
        if (frame) cancelAnimationFrame(frame);
        card.style.transform = "";
      });
    });
  }

  function initSpotlight() {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    $$(".spotlight").forEach(function (card) {
      card.addEventListener("pointermove", function (event) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", ((event.clientX - rect.left) / rect.width * 100).toFixed(1) + "%");
        card.style.setProperty("--my", ((event.clientY - rect.top) / rect.height * 100).toFixed(1) + "%");
      });
    });
  }

  function initCursor() {
    if (!window.matchMedia("(pointer: fine)").matches || reduceMotion) return;
    const dot = $(".cursor-dot");
    const ring = $(".cursor-ring");
    if (!dot || !ring) return;

    let mouseX = -100;
    let mouseY = -100;
    let ringX = -100;
    let ringY = -100;
    let frame = null;

    function loop() {
      ringX += (mouseX - ringX) * 0.18;
      ringY += (mouseY - ringY) * 0.18;
      dot.style.transform = "translate3d(" + mouseX + "px," + mouseY + "px,0) translate(-50%,-50%)";
      ring.style.transform = "translate3d(" + ringX + "px," + ringY + "px,0) translate(-50%,-50%)";
      if (Math.abs(mouseX - ringX) > 0.1 || Math.abs(mouseY - ringY) > 0.1) {
        frame = requestAnimationFrame(loop);
      } else {
        frame = null;
      }
    }

    document.addEventListener("pointermove", function (event) {
      mouseX = event.clientX;
      mouseY = event.clientY;
      document.body.classList.add("has-cursor");
      dot.classList.remove("is-hidden");
      ring.classList.remove("is-hidden");
      if (!frame) frame = requestAnimationFrame(loop);
    }, { passive: true });

    document.addEventListener("pointerleave", function () {
      dot.classList.add("is-hidden");
      ring.classList.add("is-hidden");
    });

    document.addEventListener("mouseover", function (event) {
      const target = event.target.closest("a, button, [role='button'], .swatch");
      const isText = /^(INPUT|TEXTAREA)$/.test(event.target.tagName);
      ring.classList.toggle("is-active", Boolean(target) && !isText);
    });

    document.addEventListener("mousedown", function () { ring.classList.add("is-down"); });
    document.addEventListener("mouseup", function () { ring.classList.remove("is-down"); });
  }

  function initMarquee() {
    const track = $("#marqueeTrack");
    if (!track) return;
    const group = document.createElement("div");
    group.className = "marquee-group";
    while (track.firstChild) group.appendChild(track.firstChild);
    track.appendChild(group);
    track.appendChild(group.cloneNode(true));
    requestAnimationFrame(function () { track.classList.add("is-ready"); });
  }

  function initAvatarFallback() {
    $$("img[data-avatar], .snapshot-avatar img").forEach(function (img) {
      function fail() {
        if (img.closest(".avatar-wrap")) {
          img.style.display = "none";
          return;
        }
        const wrap = img.closest(".snapshot-avatar");
        if (wrap) {
          wrap.style.display = "grid";
          wrap.style.placeItems = "center";
          wrap.style.color = "#fff";
          wrap.style.fontWeight = "700";
          wrap.style.fontFamily = "var(--font-display)";
          wrap.textContent = "M";
        }
      }
      img.addEventListener("error", fail, { once: true });
      if (img.complete && img.naturalWidth === 0) fail();
    });
  }

  function initClocks() {
    updateClocks();
    setInterval(updateClocks, 1000);
    setInterval(refreshRelativeTimes, 60000);
  }

  function initKbdHints() {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    $$('[data-kbd="palette"]').forEach(function (el) { el.textContent = isMac ? "⌘ K" : "Ctrl K"; });
  }

  /* ---------- copy wiring ---------- */
  function initCopyButtons() {
    document.addEventListener("click", async function (event) {
      const button = event.target.closest("[data-copy]");
      if (!button) return;
      event.preventDefault();
      const text = button.getAttribute("data-copy") || "";
      const messageKey = button.getAttribute("data-copy-msg") || "toast.copied";
      const copied = await copyText(text);
      toast(copied ? t(messageKey) : t("toast.copyFail"), copied ? "success" : "error");
    });
  }

  /* ---------- events ---------- */
  function initEvents() {
    const themeToggle = $("#themeToggle");
    if (themeToggle) themeToggle.addEventListener("click", toggleTheme);

    const langToggle = $("#langToggle");
    if (langToggle) langToggle.addEventListener("click", function (event) {
      const option = event.target.closest("[data-lang-opt]");
      setLanguage(option ? option.dataset.langOpt : (state.lang === "en" ? "fa" : "en"));
    });

    const menuBtn = $("#menuBtn");
    if (menuBtn) menuBtn.addEventListener("click", function () {
      if (state.menuOpen) closeMenu(false);
      else openMenu();
    });

    $$(".palette-trigger").forEach(function (trigger) {
      trigger.addEventListener("click", openPalette);
    });

    const refresh = $("#refreshActivity");
    if (refresh) refresh.addEventListener("click", function () { loadGithub(true); });

    $$("#mobileMenu a").forEach(function (link) {
      link.addEventListener("click", function () { closeMenu(false); });
    });

    document.addEventListener("click", function (event) {
      if (!state.menuOpen) return;
      if (event.target.closest("#mobileMenu") || event.target.closest("#siteHeader")) return;
      closeMenu(false);
    });

    const overlay = $("#paletteOverlay");
    if (overlay) {
      overlay.addEventListener("click", function (event) {
        if (event.target === overlay) closePalette();
      });
      overlay.addEventListener("keydown", paletteKeydown);
    }

    const paletteInput = $("#paletteInput");
    if (paletteInput) paletteInput.addEventListener("input", function () {
      state.paletteIndex = 0;
      renderPalette(paletteInput.value);
    });

    const paletteList = $("#paletteList");
    if (paletteList) {
      paletteList.setAttribute("role", "listbox");
      paletteList.addEventListener("click", function (event) {
        const item = event.target.closest("[data-palette-index]");
        if (!item) return;
        runPalette(Number(item.dataset.paletteIndex));
      });
      paletteList.addEventListener("mouseover", function (event) {
        const item = event.target.closest("[data-palette-index]");
        if (!item) return;
        const index = Number(item.dataset.paletteIndex);
        if (index === state.paletteIndex) return;
        state.paletteIndex = index;
        updatePaletteActive();
      });
    }

    document.addEventListener("keydown", function (event) {
      const isPaletteShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (isPaletteShortcut) {
        event.preventDefault();
        if (state.paletteOpen) closePalette();
        else openPalette();
        return;
      }
      if (event.key === "Escape") {
        if (state.paletteOpen) { closePalette(); return; }
        if (state.menuOpen) { closeMenu(true); return; }
      }
    });

    initRepoControls();
    initCopyButtons();
    initTerminal();
  }

  function init() {
    initPageLoader();
    initTheme();
    initLanguage();
    initMarquee();
    initReveal();
    initScroll();
    initTilt();
    initSpotlight();
    initCursor();
    initAvatarFallback();
    initClocks();
    initKbdHints();
    initEvents();
    loadGithub(false);
    loadContributionCalendar(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
