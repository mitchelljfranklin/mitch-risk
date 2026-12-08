(function () {
  const themeKey = "mitch-mockup-theme";

  function syncThemeUI() {
    const isDark = document.documentElement.classList.contains("dark");
    document.querySelectorAll(".js-theme").forEach(function (button) {
      const use = button.querySelector("use");
      if (use) use.setAttribute("href", isDark ? "#i-sun" : "#i-moon");
      const label = button.querySelector(".js-theme-label");
      if (label) label.textContent = isDark ? "Light" : "Dark";
    });
  }

  document.querySelectorAll(".js-theme").forEach(function (button) {
    button.addEventListener("click", function () {
      const isDark = document.documentElement.classList.toggle("dark");
      try {
        localStorage.setItem(themeKey, isDark ? "dark" : "light");
      } catch (error) {}
      syncThemeUI();
    });
  });

  syncThemeUI();

  const switcher = document.getElementById("page-switcher");
  if (switcher) {
    switcher.addEventListener("change", function () {
      window.location.href = switcher.value;
    });
  }

  let toastTimer = null;
  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.innerHTML =
        '<svg class="icon"><use href="#i-circle-check" /></svg><span></span>';
      document.body.appendChild(toast);
    }
    toast.querySelector("span").textContent = message;
    requestAnimationFrame(function () {
      toast.classList.add("show");
    });
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("show");
    }, 2800);
  }

  let activeSheet = null;

  function openSheet(id) {
    const sheet = document.getElementById(id);
    if (!sheet) return;
    activeSheet = sheet;
    sheet.hidden = false;
    requestAnimationFrame(function () {
      sheet.classList.add("open");
    });
    document.body.style.overflow = "hidden";
    const firstField = sheet.querySelector("input, select, textarea");
    if (firstField) firstField.focus({ preventScroll: true });
  }

  function closeSheet() {
    if (!activeSheet) return;
    const sheet = activeSheet;
    sheet.classList.remove("open");
    document.body.style.overflow = "";
    window.setTimeout(function () {
      sheet.hidden = true;
    }, 260);
    activeSheet = null;
  }

  document.querySelectorAll("[data-open-sheet]").forEach(function (button) {
    button.addEventListener("click", function () {
      openSheet(button.dataset.openSheet);
    });
  });

  document.querySelectorAll("[data-close-sheet]").forEach(function (button) {
    button.addEventListener("click", closeSheet);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeSheet();
  });

  document.querySelectorAll("[data-toast]").forEach(function (button) {
    button.addEventListener("click", function () {
      showToast(button.dataset.toast);
    });
  });

  document.querySelectorAll("[data-toast-form]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const message = form.dataset.toastForm;
      closeSheet();
      if (message) showToast(message);
    });
  });

  document.querySelectorAll(".js-view").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".js-view").forEach(function (other) {
        other.classList.toggle("active", other === button);
      });
      const cards = document.getElementById("vendorCards");
      const rows = document.getElementById("vendorRows");
      if (!cards || !rows) return;
      const showCards = button.dataset.view === "cards";
      cards.hidden = !showCards;
      rows.hidden = showCards;
    });
  });
})();
