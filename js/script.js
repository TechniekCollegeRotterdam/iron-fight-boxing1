"use strict";

// 1. Supabase-client en algemene instellingen.
const TRAINING_STYLES = ["Boksen", "Kickboksen", "Thaiboksen"];
const config = window.IRON_FIGHT_CONFIG;
let db = null;

try {
  if (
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

const $ = (id) => document.getElementById(id);
const CONFIG_MESSAGE =
  "Supabase is nog niet verbonden. Controleer js/config.js en je internetverbinding.";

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

// 2. Mobiele navigatie.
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

// 3. Lesrooster. De database wordt eenmaal geladen; filters werken lokaal.
let trainingSessions = [];

function filterTrainingSessions() {
  const day = $("day-filter").value;
  const style = $("style-filter").value;
  return trainingSessions.filter(
    (session) =>
      (!day || session.day === day) && (!style || session.style === style),
  );
}

function renderTrainingSessions() {
  const results = filterTrainingSessions();
  const tbody = $("schedule-body");
  tbody.replaceChildren();

  // Gebruik textContent in plaats van innerHTML om data veilig te tonen.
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

async function initializeSchedule() {
  if (!$("schedule-body")) return;
  const status = $("schedule-status");
  const controls = [$("day-filter"), $("style-filter"), $("reset-filters")];
  controls.forEach((control) => {
    control.disabled = true;
  });
  if (!requireDatabase(status)) return;

  try {
    const { data, error } = await db
      .from("training_sessions")
      .select("day, start_time, end_time, style, trainer")
      .order("day_order", { ascending: true })
      .order("start_time", { ascending: true });
    if (error) throw error;
    trainingSessions = data ?? [];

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

// 4. Herbruikbare formuliervalidatie en foutafhandeling.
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

function bindForm(formId, statusId, handler) {
  const form = $(formId);
  if (!form) return;
  const status = $(statusId);
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    showStatus(status, "");
    if (!validateForm(form, status) || !requireDatabase(status)) return;
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      await handler(new FormData(form), status, form);
    } catch (error) {
      // Geen wachtwoorden, e-mailadressen of volledige verzoeken loggen.
      console.error("Verzoek mislukt:", error.code || error.name || "onbekend");
      showStatus(
        status,
        "De actie is niet gelukt. Controleer je verbinding en probeer opnieuw.",
        "error",
      );
    } finally {
      button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });
}

// 5. Proeflesaanvraag. Alleen INSERT is toegestaan door de RLS-policy.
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
    .insert({ full_name: name, email, training });
  // Vraag geen rij terug met .select(): aanvragen mogen niet publiek leesbaar zijn.
  if (error) throw error;
  form.reset();
  showStatus(status, "Bedankt! Je proeflesaanvraag is opgeslagen.", "success");
});

// 6. Registreren met Supabase Authentication.
bindForm("register-form", "register-status", async (data, status, form) => {
  const name = String(data.get("name")).trim();
  const email = String(data.get("email")).trim();
  const password = String(data.get("password"));
  if (
    name.length < 2 ||
    password.length < 8 ||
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
    // Bij ingeschakelde e-mailbevestiging wordt nog geen sessie aangemaakt.
    showStatus(
      status,
      "Controleer je inbox. Als registratie mogelijk is, ontvang je een bevestigingsmail.",
      "success",
    );
  }
});

// 7. Inloggen. Wachtwoorden worden uitsluitend door Supabase Auth verwerkt.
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

// 8. Ledenomgeving. getUser controleert de gebruiker bij Supabase Auth.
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

// 9. Uitloggen en navigatie aanpassen aan de sessie.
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

function updateNavigation(session) {
  $("login-link").textContent = session ? "Mijn account" : "Inloggen";
  $("login-link").href = session ? "dashboard.html" : "login.html";
  $("register-link").hidden = Boolean(session);
}

if (db) {
  db.auth.onAuthStateChange((event, session) => {
    updateNavigation(session);
    if (event === "SIGNED_OUT" && $("dashboard-content")) {
      $("dashboard-content").hidden = true;
      location.replace("login.html");
    }
  });
}

initializeSchedule();
initializeDashboard();
