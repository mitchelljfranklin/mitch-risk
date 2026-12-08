import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const assetsDirectory = path.join(root, "assets");
const pagesDirectory = path.join(root, "pages");
const spritePath = path.join(assetsDirectory, "icons.svg");

const iconNames = [
  "activity",
  "alert-triangle",
  "arrow-down-right",
  "arrow-left",
  "arrow-up-right",
  "bell",
  "book-open",
  "braces",
  "briefcase",
  "building-2",
  "calendar",
  "calendar-clock",
  "chart-column",
  "check",
  "chevron-down",
  "chevron-left",
  "chevron-right",
  "chevron-up",
  "circle-check",
  "circle-help",
  "clipboard-check",
  "clipboard-list",
  "clipboard-pen-line",
  "clock",
  "columns-2",
  "dollar-sign",
  "download",
  "ellipsis",
  "external-link",
  "file-text",
  "folder",
  "gauge",
  "globe",
  "hard-drive",
  "heart-pulse",
  "inbox",
  "key-round",
  "layout-dashboard",
  "layout-grid",
  "library",
  "link-2",
  "list-checks",
  "list-filter",
  "lock-keyhole",
  "log-out",
  "mail",
  "message-square",
  "moon",
  "more-horizontal",
  "palette",
  "panel-left",
  "paperclip",
  "pencil",
  "plus",
  "refresh-cw",
  "rows-3",
  "save",
  "scroll-text",
  "search",
  "send",
  "settings",
  "shield",
  "shield-alert",
  "shield-check",
  "shield-ellipsis",
  "sun",
  "tag",
  "target",
  "trending-down",
  "trending-up",
  "upload",
  "user-plus",
  "user-round",
  "users",
  "webhook",
  "x",
];

const pages = [
  {
    key: "dashboard",
    file: "dashboard.html",
    title: "Dashboard",
    crumbs: ["Workspace", "Dashboard"],
    label: "Dashboard",
  },
  {
    key: "vendors",
    file: "vendors.html",
    title: "Vendors",
    crumbs: ["Workspace", "Vendors"],
    label: "Vendors",
  },
  {
    key: "vendor-detail",
    file: "vendor-detail.html",
    title: "Vendor — Salesforce",
    crumbs: ["Workspace", "Vendors", "Salesforce"],
    label: "Vendor detail",
  },
  {
    key: "assessments",
    file: "assessments.html",
    title: "Assessments",
    crumbs: ["Workspace", "Assessments"],
    label: "Assessments",
  },
  {
    key: "findings",
    file: "findings.html",
    title: "Risk register",
    crumbs: ["Workspace", "Risk register"],
    label: "Risk register",
  },
  {
    key: "admin-general",
    file: "admin-general.html",
    title: "Admin — General",
    crumbs: ["Admin", "General"],
    label: "Admin / General",
    admin: true,
  },
  {
    key: "admin-users",
    file: "admin-users.html",
    title: "Admin — Users",
    crumbs: ["Admin", "Users"],
    label: "Admin / Users",
    admin: true,
  },
];

const workspaceGroups = [
  {
    items: [
      {
        label: "Dashboard",
        href: "dashboard.html",
        icon: "layout-dashboard",
        match: ["dashboard"],
      },
    ],
  },
  {
    label: "Risk",
    items: [
      {
        label: "Vendors",
        href: "vendors.html",
        icon: "building-2",
        match: ["vendors", "vendor-detail"],
        count: "24",
      },
      {
        label: "Assessments",
        href: "assessments.html",
        icon: "clipboard-check",
        match: ["assessments"],
      },
      {
        label: "Risk register",
        href: "findings.html",
        icon: "shield-alert",
        match: ["findings"],
      },
      {
        label: "Self-assessment",
        href: "#",
        icon: "clipboard-pen-line",
        match: ["self-assessment"],
      },
    ],
  },
  {
    label: "Frameworks",
    items: [
      {
        label: "Frameworks",
        href: "#",
        icon: "library",
        match: ["frameworks"],
      },
      {
        label: "Templates",
        href: "#",
        icon: "clipboard-list",
        match: ["templates"],
      },
    ],
  },
  {
    label: "Manage",
    items: [
      {
        label: "Trust Center",
        href: "#",
        icon: "shield-ellipsis",
        match: ["trust-center"],
      },
      {
        label: "Admin",
        href: "admin-general.html",
        icon: "settings",
        match: ["admin-general", "admin-users"],
      },
    ],
  },
];

const adminGroups = [
  {
    items: [
      {
        label: "Back to workspace",
        href: "dashboard.html",
        icon: "arrow-left",
        match: [],
      },
    ],
  },
  {
    label: "Workspace",
    items: [
      {
        label: "General",
        href: "admin-general.html",
        icon: "building-2",
        match: ["admin-general"],
      },
      { label: "Appearance", href: "#", icon: "palette", match: [] },
    ],
  },
  {
    label: "Email",
    items: [
      { label: "Email", href: "#", icon: "mail", match: [] },
      { label: "Email tracking", href: "#", icon: "inbox", match: [] },
    ],
  },
  {
    label: "Assessments",
    items: [
      { label: "Scoring", href: "#", icon: "target", match: [] },
      { label: "Scheduling", href: "#", icon: "calendar-clock", match: [] },
    ],
  },
  {
    label: "Files",
    items: [{ label: "Storage", href: "#", icon: "hard-drive", match: [] }],
  },
  {
    label: "Access & security",
    items: [
      {
        label: "Users",
        href: "admin-users.html",
        icon: "users",
        match: ["admin-users"],
      },
      { label: "Roles", href: "#", icon: "shield-check", match: [] },
      { label: "Sign-in", href: "#", icon: "key-round", match: [] },
      { label: "Rate limits", href: "#", icon: "gauge", match: [] },
    ],
  },
  {
    label: "Integrations",
    items: [
      { label: "API", href: "#", icon: "braces", match: [] },
      { label: "Webhooks", href: "#", icon: "webhook", match: [] },
    ],
  },
  {
    label: "Platform",
    items: [
      {
        label: "Trust Center",
        href: "#",
        icon: "shield-ellipsis",
        match: [],
      },
      { label: "Audit log", href: "#", icon: "scroll-text", match: [] },
      { label: "Health", href: "#", icon: "heart-pulse", match: [] },
    ],
  },
];

function icon(name) {
  return `<svg class="icon"><use href="#i-${name}" /></svg>`;
}

function renderNav(page, groups) {
  const groupsHtml = groups
    .map((group) => {
      const label = group.label
        ? `<div class="nav-label">${group.label}</div>`
        : "";
      const items = group.items
        .map((item) => {
          const isActive = item.match.includes(page.key);
          const count = item.count
            ? `<span class="nav-count">${item.count}</span>`
            : "";
          return `<a class="nav-item${isActive ? " active" : ""}" href="${item.href}">
            <span class="nav-icon">${icon(item.icon)}</span>
            <span>${item.label}</span>
            ${count}
          </a>`;
        })
        .join("");
      return `<div class="nav-group">${label}${items}</div>`;
    })
    .join("\n");

  return `<div class="brand">
      <span class="brand-mark">${icon("shield-check")}</span>
      <span class="brand-copy">
        <span class="brand-name">Mitch Risk</span>
        <span class="brand-org">${page.admin ? "Admin" : "Acme Pty Ltd"}</span>
      </span>
    </div>
    ${groupsHtml}
    <div class="sidebar-foot">
      <span class="avatar">SC</span>
      <span class="sidebar-foot-copy">
        <span class="sidebar-foot-name">Sam Carter</span>
        <span class="sidebar-foot-role">${page.admin ? "Admin" : "Administrator"}</span>
      </span>
      <button class="icon-btn" type="button" aria-label="Account menu">
        ${icon("chevron-down")}
      </button>
    </div>`;
}

function renderCrumbs(page) {
  const parts = page.crumbs
    .map((crumb, index) => {
      if (index === page.crumbs.length - 1) {
        return `<strong>${crumb}</strong>`;
      }
      return `<span>${crumb}</span>`;
    })
    .join("<span>·</span>");
  return parts;
}

function renderSwitcher(page) {
  const workspacePages = pages.filter((entry) => !entry.admin);
  const adminPages = pages.filter((entry) => entry.admin);
  const options = (entries) =>
    entries
      .map(
        (entry) =>
          `<option value="${entry.file}"${entry.key === page.key ? " selected" : ""}>${entry.label}</option>`,
      )
      .join("");

  return `<div class="mockup-bar">
      <span class="mockup-label">Mockup</span>
      <select id="page-switcher" aria-label="Switch mockup page">
        <optgroup label="Workspace">${options(workspacePages)}</optgroup>
        <optgroup label="Admin">${options(adminPages)}</optgroup>
      </select>
      <span class="mockup-spacer"></span>
      <button class="js-theme" type="button">
        ${icon("moon")}
        <span class="js-theme-label">Dark</span>
      </button>
    </div>`;
}

async function loadSprite() {
  try {
    return await readFile(spritePath, "utf8");
  } catch (error) {
    const symbols = await Promise.all(
      iconNames.map(async (name) => {
        const response = await fetch(
          `https://unpkg.com/lucide-static@0.577.0/icons/${name}.svg`,
        );
        if (!response.ok) {
          throw new Error(`Could not fetch icon ${name}: ${response.status}`);
        }
        const svg = await response.text();
        const inner = svg
          .replace(/^[\s\S]*?<svg[^>]*>/, "")
          .replace(/<\/svg>[\s\S]*$/, "")
          .trim();
        return `<symbol id="i-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</symbol>`;
      }),
    );
    const sprite = `<svg xmlns="http://www.w3.org/2000/svg" style="position: absolute; width: 0; height: 0; overflow: hidden" aria-hidden="true">\n${symbols.join("\n")}\n</svg>`;
    await writeFile(spritePath, sprite, "utf8");
    return sprite;
  }
}

const sprite = await loadSprite();

for (const page of pages) {
  const content = (
    await readFile(path.join(pagesDirectory, `${page.key}.html`), "utf8")
  ).trim();
  const groups = page.admin ? adminGroups : workspaceGroups;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${page.title} — Mitch Risk mockup</title>
    <link rel="stylesheet" href="assets/styles.css" />
    <script>
      (function () {
        try {
          var stored = localStorage.getItem("mitch-mockup-theme");
          if (stored === "dark") document.documentElement.classList.add("dark");
        } catch (error) {}
      })();
    </script>
  </head>
  <body data-page="${page.key}">
    ${sprite}
    ${renderSwitcher(page)}

    <div class="auth-shell">
      <aside class="sidebar">
        ${renderNav(page, groups)}
      </aside>

      <div class="shell">
        <header class="topbar">
          <button class="icon-btn" type="button" aria-label="Toggle sidebar">
            ${icon("panel-left")}
          </button>
          <div class="crumbs">${renderCrumbs(page)}</div>
          <div class="topbar-spacer"></div>
          <button class="search-hint" type="button">
            ${icon("search")}
            <span>Search or jump to…</span>
            <kbd>⌘K</kbd>
          </button>
          <button class="icon-btn js-theme" type="button" aria-label="Toggle dark mode">
            ${icon("moon")}
          </button>
          <span class="avatar">SC</span>
        </header>

        <main class="page">
${content}
        </main>
      </div>
    </div>

    <script src="assets/app.js"></script>
  </body>
</html>
`;

  await writeFile(path.join(root, page.file), html, "utf8");
}

console.log(`Built ${pages.length} pages into ${root}`);
