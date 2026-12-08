"use strict";

// ============================================================
// 1. SUPABASE-CLIENT EN ALGEMENE INSTELLINGEN
// ============================================================

const TRAINING_STYLES = ["Boksen", "Kickboksen", "Thaiboksen"];

const config = window.IRON_FIGHT_CONFIG;

let db = null;

try {
  if (
    // ?. voorkomt een fout wanneer config niet bestaat.
    config?.supabaseUrl.startsWith("https://") &&
    config.supabaseKey &&
    !config.supabaseKey.startsWith("VUL_") &&
    config.supabaseKey.startsWith("sb_publishable_") &&
    window.supabase
  ) {
    db = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
  }
} catch (error) {
  console.error("Supabase kon niet worden ingesteld:", error.message);
}

// => wordt gebruikt om een arrow function te maken.
const $ = (id) => document.getElementById(id);

const CONFIG_MESSAGE =
  "Supabase is nog niet verbonden. Controleer js/config.js en je internetverbinding.";

// ============================================================
// ALGEMENE HULPFUNCTIES
// ============================================================

function showStatus(element, message, type = "") {
  if (!element) return;

  element.textContent = message;

  element.className = `status${type ? ` ${type}` : ""}`;
}

function requireDatabase(status) {
  if (db) return true;

  showStatus(status, CONFIG_MESSAGE, "error");

  return false;
}

// ============================================================
// 2. MOBIELE NAVIGATIE
// ============================================================

const menuToggle = document.querySelector(".menu-toggle");

const mainNav = $("main-nav");

menuToggle.addEventListener("click", () => {
  const open = mainNav.classList.toggle("is-open");

  menuToggle.setAttribute("aria-expanded", String(open));
});

mainNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    mainNav.classList.remove("is-open");

    menuToggle.setAttribute("aria-expanded", "false");
  }
});

// ============================================================
// 3. LESROOSTER EN FILTERFUNCTIES
// ============================================================

let trainingSessions = [];

// ============================================================
// 3.1 TRAININGEN FILTEREN
// ============================================================

function filterTrainingSessions() {
  const day = $("day-filter").value;

  const style = $("style-filter").value;

  return trainingSessions.filter(
    (session) =>
      (!day || session.day === day) && (!style || session.style === style),
  );
}

// ============================================================
// 3.2 TRAININGEN WEERGEVEN IN DE HTML-TABEL
// ============================================================

function renderTrainingSessions() {
  const results = filterTrainingSessions();

  const tbody = $("schedule-body");

  tbody.replaceChildren();

  for (const session of results) {
    const row = document.createElement("tr");

    const values = [
      session.day,

      `${session.start_time.slice(0, 5)} – ${session.end_time.slice(0, 5)}`,

      session.style,

      session.trainer,
    ];

    for (const value of values) {
      const cell = document.createElement("td");

      // Plaatst de waarde als gewone tekst in de tabelcel.
      // Dit helpt XSS te voorkomen doordat HTML niet wordt uitgevoerd.
      cell.textContent = value;

      row.append(cell);
    }

    tbody.append(row);
  }

  showStatus(
    $("schedule-status"),

    results.length === 0
      ? "Geen trainingen gevonden. Probeer een andere dag of boksstijl."
      : `${results.length} ${results.length === 1 ? "training gevonden" : "trainingen gevonden"}.`,
  );
}

// ============================================================
// 3.3 LESROOSTER OPHALEN UIT SUPABASE
// ============================================================

// async maakt het mogelijk om await binnen de functie te gebruiken.
async function initializeSchedule() {
  if (!$("schedule-body")) return;

  const status = $("schedule-status");

  const controls = [$("day-filter"), $("style-filter"), $("reset-filters")];

  controls.forEach((control) => {
    control.disabled = true;
  });

  if (!requireDatabase(status)) return;

  try {
    // await wacht totdat Supabase antwoord geeft.
    // Destructuring haalt data en error uit het antwoord.
    const { data, error } = await db

      .from("training_sessions")

      .select("day, start_time, end_time, style, trainer")

      .order("day_order", { ascending: true })

      .order("start_time", { ascending: true });

    throwIfPlaceholder: if (error) throw error;

    // ?? gebruikt een lege array als data null of undefined is.
    trainingSessions = data ?? [];

    // URLSearchParams leest parameters uit de website-URL.
    const style = new URLSearchParams(location.search).get("style");

    if (TRAINING_STYLES.includes(style)) $("style-filter").value = style;

    $("day-filter").addEventListener("change", renderTrainingSessions);

    $("style-filter").addEventListener("change", renderTrainingSessions);

    $("reset-filters").addEventListener("click", () => {
      $("day-filter").value = "";

      $("style-filter").value = "";

      renderTrainingSessions();
    });

    controls.forEach((control) => {
      control.disabled = false;
    });

    renderTrainingSessions();
  } catch (error) {
    console.error("Lesrooster laden mislukt:", error.message);

    showStatus(
      status,
      "Het lesrooster kon niet worden geladen. Vernieuw de pagina of controleer de verbinding.",
      "error",
    );
  }
}

// ============================================================
// 4. FORMULIERVALIDATIE EN FOUTAFHANDELING
// ============================================================

// ============================================================
// 4.1 FORMULIER CONTROLEREN
// ============================================================

function validateForm(form, status) {
  for (const field of form.querySelectorAll("input, select")) {
    field.removeAttribute("aria-invalid");

    if (field.type !== "password" && field.tagName === "INPUT")
      field.value = field.value.trim();
  }

  const invalid = form.querySelector(":invalid");

  if (invalid) {
    const label =
      invalid.labels?.[0]?.textContent.replace("*", "").trim() || "dit veld";

    invalid.setAttribute("aria-invalid", "true");

    showStatus(
      status,
      `Controleer ${label}: ${invalid.validationMessage}`,
      "error",
    );

    invalid.focus();

    return false;
  }

  return true;
}

// ============================================================
// 4.2 HERBRUIKBARE FORMULIERVERWERKING
// ============================================================

function bindForm(formId, statusId, handler) {
  const form = $(formId);

  if (!form) return;

  const status = $(statusId);

  const button = form.querySelector('button[type="submit"]');

  form.addEventListener("submit", async (event) => {
    // Voorkomt dat de browser het formulier standaard verstuurt
    // en de pagina daarbij opnieuw laadt.
    event.preventDefault();

    if (button.disabled) return;

    showStatus(status, "");

    if (!validateForm(form, status) || !requireDatabase(status)) return;

    button.disabled = true;

    form.setAttribute("aria-busy", "true");

    try {
      await handler(new FormData(form), status, form);
    } catch (error) {
      console.error("Verzoek mislukt:", error.code || error.name || "onbekend");

      showStatus(
        status,
        "De actie is niet gelukt. Controleer je verbinding en probeer opnieuw.",
        "error",
      );

      // finally wordt uitgevoerd na try of catch.
      // Hierdoor wordt de knop ook na een fout weer beschikbaar.
    } finally {
      button.disabled = false;

      form.removeAttribute("aria-busy");
    }
  });
}

// ============================================================
// 5. PROEFLESAANVRAAG VERWERKEN
// ============================================================

bindForm("trial-form", "trial-status", async (data, status, form) => {
  const name = String(data.get("name")).trim();

  const email = String(data.get("email")).trim();

  const training = String(data.get("training"));

  if (name.length < 2 || !TRAINING_STYLES.includes(training)) {
    showStatus(
      status,
      "Vul een geldige naam in en selecteer een training.",
      "error",
    );

    return;
  }

  const { error } = await db

    .from("trial_requests")

    .insert({
      full_name: name,

      email,

      training,
    });

  // We gebruiken geen select() na insert().
  // Bezoekers mogen aanvragen toevoegen, maar niet uitlezen.
  // Dit wordt afgedwongen door de ingestelde databasebeveiliging.

  if (error) throw error;

  form.reset();

  showStatus(status, "Bedankt! Je proeflesaanvraag is opgeslagen.", "success");
});

// ============================================================
// 6. REGISTREREN MET SUPABASE AUTHENTICATION
// ============================================================

bindForm("register-form", "register-status", async (data, status, form) => {
  const name = String(data.get("name")).trim();

  const email = String(data.get("email")).trim();

  const password = String(data.get("password"));

  if (
    name.length < 2 ||
    password.length < 8 ||
    // TextEncoder zet het wachtwoord om naar UTF-8 bytes.
    // Het wachtwoord mag maximaal 72 bytes bevatten.
    new TextEncoder().encode(password).length > 72
  ) {
    showStatus(
      status,
      "Gebruik een geldige naam en een wachtwoord van minimaal 8 tekens (maximaal 72 UTF-8 bytes).",
      "error",
    );

    return;
  }

  if (password !== data.get("confirm")) {
    $("register-confirm").setAttribute("aria-invalid", "true");

    $("register-confirm").focus();

    showStatus(status, "De wachtwoorden komen niet overeen.", "error");

    return;
  }

  const { data: result, error } = await db.auth.signUp({
    email,

    // Geeft het wachtwoord door aan Supabase Authentication.
    // Supabase verwerkt en hasht het wachtwoord aan de serverkant.
    password,

    options: {
      data: { full_name: name },

      emailRedirectTo: new URL("dashboard.html", location.href).href,
    },
  });

  if (error) {
    showStatus(
      status,

      error.code === "over_email_send_rate_limit"
        ? "Er zijn te veel e-mails verstuurd. Probeer het later opnieuw."
        : "Registreren is niet gelukt. Controleer je gegevens of probeer het later opnieuw.",

      "error",
    );

    return;
  }

  form.reset();

  if (result.session) {
    location.replace("dashboard.html");
  } else {
    showStatus(
      status,
      "Controleer je inbox. Als registratie mogelijk is, ontvang je een bevestigingsmail.",
      "success",
    );
  }
});

// ============================================================
// 7. INLOGGEN MET SUPABASE AUTHENTICATION
// ============================================================

bindForm("login-form", "login-status", async (data, status) => {
  const { error } = await db.auth.signInWithPassword({
    email: String(data.get("email")).trim(),

    password: String(data.get("password")),
  });

  if (error) {
    showStatus(
      status,

      error.code === "email_not_confirmed"
        ? "Bevestig eerst je e-mailadres via de bevestigingsmail."
        : "Inloggen is niet gelukt. Controleer je e-mailadres en wachtwoord of probeer later opnieuw.",

      "error",
    );

    return;
  }

  location.replace("dashboard.html");
});

// ============================================================
// 8. PERSOONLIJKE LEDENOMGEVING
// ============================================================

async function initializeDashboard() {
  if (!$("dashboard-content")) return;

  const status = $("dashboard-status");

  if (!requireDatabase(status)) return;

  try {
    const { data, error } = await db.auth.getUser();

    if (error || !data?.user) {
      if (
        !error ||
        error.name === "AuthSessionMissingError" ||
        // Controleert of de server een autorisatiefout teruggeeft.
        // 401 betekent niet geauthenticeerd.
        // 403 betekent dat toegang is geweigerd.
        [401, 403].includes(error.status)
      ) {
        location.replace("login.html");

        return;
      }

      throw error;
    }

    const user = data.user;

    const rawName = user.user_metadata?.full_name;

    const name =
      typeof rawName === "string" && rawName.trim()
        ? rawName.trim()
        : "Sporter";

    $("member-name").textContent = name;

    $("profile-name").textContent = name;

    $("profile-email").textContent = user.email || "Niet beschikbaar";

    $("dashboard-content").hidden = false;

    showStatus(status, "");
  } catch (error) {
    showStatus(
      status,
      "Je account kon niet worden gecontroleerd. Vernieuw de pagina.",
      "error",
    );
  }
}

// ============================================================
// 9. UITLOGGEN EN NAVIGATIE AANPASSEN
// ============================================================

// ============================================================
// 9.1 GEBRUIKER UITLOGGEN
// ============================================================

$("logout-button")?.addEventListener("click", async () => {
  const button = $("logout-button");

  button.disabled = true;

  try {
    const { error } = await db.auth.signOut({ scope: "local" });

    if (error) throw error;

    location.replace("login.html");
  } catch (error) {
    showStatus(
      $("dashboard-status"),
      "Uitloggen is niet gelukt. Probeer opnieuw.",
      "error",
    );
  } finally {
    button.disabled = false;
  }
});

// ============================================================
// 9.2 NAVIGATIE AANPASSEN AAN DE INLOGSTATUS
// ============================================================

function updateNavigation(session) {
  $("login-link").textContent = session ? "Mijn account" : "Inloggen";

  $("login-link").href = session ? "dashboard.html" : "login.html";

  $("register-link").hidden = Boolean(session);
}

// ============================================================
// 9.3 VERANDERINGEN IN DE INLOGSESSIE CONTROLEREN
// ============================================================

if (db) {
  db.auth.onAuthStateChange((event, session) => {
    updateNavigation(session);

    if (event === "SIGNED_OUT" && $("dashboard-content")) {
      $("dashboard-content").hidden = true;

      location.replace("login.html");
    }
  });
}

// ============================================================
// 10. WEBSITEFUNCTIES INITIALISEREN
// ============================================================

initializeSchedule();

initializeDashboard();
