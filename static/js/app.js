"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const safeHttps = url => {
  try { const parsed = new URL(url); return parsed.protocol === "https:" ? parsed.href : ""; }
  catch { return ""; }
};
const unlockForm = $("#unlock-form");
const welcome = $("#welcome");
const invitation = $("#invitation");
const openButton = $("#open-envelope");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let opening = false;
let claim = null;
let potluckTimer = null;
let observer;

function report(target, message, type = "notice") {
  const status = target.matches(".form-status") ? target : $(".form-status", target);
  status.textContent = message;
  status.dataset.type = type;
}
function busy(form, value) {
  $('button[type="submit"]', form).disabled = value;
}

async function api(path, body, options = {}) {
  const response = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    cache: "no-store",
    ...(body === undefined ? {} : { headers: {"Content-Type": "application/json"}, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && !options.login) {
    // Remove all protected content from the page if the session expires.
    location.replace("/?unlock=1");
    throw new Error("Please unlock the invitation again.");
  }
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Something went wrong. Please check your entries and try again.");
  return data;
}

function populate(config) {
  document.querySelectorAll("[data-bind]").forEach(node => {
    const value = node.dataset.bind.split(".").reduce((obj, key) => obj?.[key], config);
    node.textContent = value ?? "";
  });
  document.title = `${config.couple.names} | Our Wedding`;
  // The real names and date only populate after authenticated unlock.
  $(".mini-names").textContent = config.couple.names;
  $(".mini-date").textContent = config.event.date;
  const directions = safeHttps(config.event.directionsUrl);
  if (directions) {
    $("#directions-link").href = directions;
    $("#directions-link").hidden = false;
  }
  if (config.event.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.event.contactEmail)) {
    $("#contact-link").href = "mailto:" + config.event.contactEmail;
  } else {
    $(".contact").hidden = true;
  }
  $("#schedule").replaceChildren();
  config.schedule.forEach(item => {
    const li = make("li");
    li.append(make("span", item.time, "timeline-time"), make("span", item.title, "timeline-title"));
    $("#schedule").append(li);
  });
  $("#registry-links").replaceChildren();
  config.registry.forEach(item => {
    const url = safeHttps(item.url);
    const card = make(url ? "a" : "div", null, "registry-card");
    if (url) {
      card.href = url; card.target = "_blank"; card.rel = "noopener noreferrer";
    }
    card.append(make("span", "✧", "registry-icon"), make("h3", item.name), make("p", item.description),
      make("span", url ? "View registry ↗" : "Link coming soon", "inline-link"));
    $("#registry-links").append(card);
  });
  $("#faq-list").replaceChildren();
  config.faq.forEach(item => {
    const details = make("details");
    details.append(make("summary", item.question), make("p", item.answer));
    $("#faq-list").append(details);
  });
}

function revealSections() {
  if (observer) observer.disconnect();
  if (reducedMotion.matches || !("IntersectionObserver" in window)) return;
  observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.remove("await-reveal");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll(".reveal").forEach(node => {
    if (node.getBoundingClientRect().top > innerHeight) node.classList.add("await-reveal");
    observer.observe(node);
  });
}

function showPassword() {
  unlockForm.hidden = false;
  $("#wedding-password").focus({preventScroll: false});
}
openButton.addEventListener("click", showPassword);
if (new URLSearchParams(location.search).get("unlock") === "1") showPassword();

unlockForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (opening) return;
  opening = true;
  busy(unlockForm, true);
  report(unlockForm, "Unlocking…");
  try {
    await api("unlock", {password: $("#wedding-password").value}, {login: true});
    $("#wedding-password").value = "";
    const config = await api("invitation");
    populate(config);
    unlockForm.hidden = true;
    openButton.disabled = true;
    welcome.classList.add("opening");
    if (!reducedMotion.matches) await new Promise(resolve => setTimeout(resolve, 1250));
    welcome.hidden = true;
    invitation.hidden = false;
    window.scrollTo(0, 0);
    $("#hero-heading").focus({preventScroll: true});
    revealSections();
    refreshPotluck();
    potluckTimer = setInterval(() => {
      if (!document.hidden) refreshPotluck();
    }, 15000);
  } catch (error) {
    report(unlockForm, error.message, "error");
  } finally {
    opening = false;
    busy(unlockForm, false);
  }
});
$("#close-invitation").addEventListener("click", async () => {
  const button = $("#close-invitation");
  button.disabled = true;
  try {
    await api("lock", {});
    clearInterval(potluckTimer);
    location.replace("/");
  } catch {
    button.disabled = false;
    alert("Could not lock the invitation. Please try again or close this browser tab.");
  }
});
// A restored browser-history page must not expose a previously unlocked document.
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });

const lookup = $("#lookup-form");
const rsvp = $("#rsvp-form");
const confirmation = $("#rsvp-confirmation");

function resetGuest() {
  claim = null;
  rsvp.reset();
  lookup.reset();
  $("#guest-seats").replaceChildren();
  $("#ceremony-invitation").hidden = true;
  ["time", "venue", "address", "note"].forEach(key => { $("#ceremony-" + key).textContent = ""; });
  confirmation.hidden = true;
  rsvp.hidden = true;
  lookup.hidden = false;
  report(lookup, "");
  $("#first-name").focus();
}
$("#different-guest").addEventListener("click", resetGuest);
$("#another-guest").addEventListener("click", resetGuest);

function showReceipt(data, previous = false) {
  claim = null;
  lookup.hidden = true;
  rsvp.hidden = true;
  confirmation.hidden = false;
  const count = data.attending_count;
  $("#rsvp-receipt").textContent = (previous ? "Your RSVP is already on file. " : "Your RSVP has been saved. ") +
    (count === 0 ? "We've recorded that your party cannot attend." : `${count} ${count === 1 ? "guest" : "guests"} attending the reception.`);
  $("#ceremony-invitation").hidden = !data.ceremony;
  ["time", "venue", "address", "note"].forEach(key => {
    $("#ceremony-" + key).textContent = data.ceremony?.[key] ?? "";
  });
  rsvp.reset();
  $("#guest-seats").replaceChildren();
}

function seatRow(index, primaryName) {
  const field = make("fieldset", null, "guest-seat");
  field.append(make("legend", index === 0 ? primaryName + " (primary guest)" : "Guest " + (index + 1)));
  const select = make("select");
  select.required = true;
  select.setAttribute("aria-label", "Attendance for seat " + (index + 1));
  [["", "Choose attendance"], ["yes", "Joyfully accepts"], ["no", "Regretfully declines"]].forEach(([value, label]) => {
    const opt = make("option", label); opt.value = value; select.append(opt);
  });
  const input = make("input");
  input.setAttribute("aria-label", "Name for guest " + (index + 1));
  input.maxLength = 160;
  input.placeholder = "Full name";
  input.dataset.seatName = "";
  if (index === 0) { input.value = primaryName; input.readOnly = true; input.hidden = true; }
  select.addEventListener("change", () => {
    if (index !== 0) input.required = select.value === "yes";
    if (index !== 0) input.placeholder = select.value === "no" ? "Name (optional if not attending)" : "Full name";
  });
  field.append(select, input);
  return field;
}
lookup.addEventListener("submit", async event => {
  event.preventDefault();
  busy(lookup, true);
  report(lookup, "Looking for your invitation…");
  try {
    const data = await api("guest/lookup", {
      first_name: $("#first-name").value,
      last_name: $("#last-name").value,
      code: $("#party-code").value
    });
    $("#party-code").value = "";
    if (data.already_replied) { showReceipt(data, true); return; }
    claim = data.claim;
    $("#reserved-seats").textContent = `Congratulations, ${data.name}! We reserved ${data.seats} ${data.seats === 1 ? "seat" : "seats"} for you and your party.`;
    $("#guest-seats").replaceChildren();
    for (let i = 0; i < data.seats; i++) $("#guest-seats").append(seatRow(i, data.name));
    lookup.hidden = true;
    rsvp.hidden = false;
    report(rsvp, "");
    $("#contact-method").focus();
  } catch (error) { report(lookup, error.message, "error"); }
  finally { busy(lookup, false); }
});
$("#contact-method").addEventListener("change", updateContact);
function updateContact() {
  const email = $("#contact-method").value === "email";
  const input = $("#guest-contact");
  input.type = email ? "email" : "tel";
  input.autocomplete = email ? "email" : "tel";
  $("#guest-contact-label").textContent = email ? "Email address" : "Phone number";
}
rsvp.addEventListener("reset", () => setTimeout(updateContact, 0));
rsvp.addEventListener("submit", async event => {
  event.preventDefault();
  if (!claim) return;
  busy(rsvp, true);
  report(rsvp, "Saving your RSVP…");
  const seats = Array.from($("#guest-seats").children).map(field => ({
    name: $("input", field).value,
    attending: $("select", field).value === "yes"
  }));
  try {
    const data = await api("rsvp", {
      claim, seats, contact_method: $("#contact-method").value,
      contact: $("#guest-contact").value, dietary: $("#diet").value, message: $("#message").value
    });
    showReceipt(data);
  } catch (error) { report(rsvp, error.message, "error"); }
  finally { busy(rsvp, false); }
});

const potluckForm = $("#potluck-form");
let refreshing = false;
async function refreshPotluck() {
  if (refreshing) return;
  refreshing = true;
  try {
    const data = await api("potluck");
    const list = $("#food-list");
    list.replaceChildren();
    const select = $("#category");
    const old = select.value;
    select.replaceChildren(make("option", "Select a category"));
    select.firstChild.value = "";
    data.categories.forEach(category => {
      const entries = data.dishes.filter(dish => dish.category === category);
      const entry = make("div", null, "food-item");
      const content = make("div");
      content.append(make("strong", category), make("p", `${entries.length} ${entries.length === 1 ? "dish" : "dishes"} · ${entries.reduce((total, dish) => total + dish.servings, 0)} servings`, "dish-total"));
      if (!entries.length) content.append(make("p", "Nothing planned yet."));
      else {
        const ul = make("ul", null, "dish-list");
        entries.forEach(dish => {
          ul.append(make("li", `${dish.servings} servings of ${dish.dish}` + (dish.allergens ? ` (allergens: ${dish.allergens})` : "")));
        });
        content.append(ul);
      }
      entry.append(make("span", "✿", "food-icon"), content);
      list.append(entry);
      const option = make("option", category); option.value = category; select.append(option);
    });
    if (data.categories.includes(old)) select.value = old;
    report($("#potluck-board-status"), "Updated just now.");
  } catch (error) { report($("#potluck-board-status"), "Couldn't refresh dishes. Please try again.", "error"); }
  finally { refreshing = false; }
}
$("#refresh-potluck").addEventListener("click", refreshPotluck);
potluckForm.addEventListener("submit", async event => {
  event.preventDefault();
  busy(potluckForm, true);
  report(potluckForm, "Saving your dish…");
  const body = Object.fromEntries(new FormData(potluckForm));
  body.servings = Number(body.servings);
  try {
    await api("potluck", body);
    report(potluckForm, "Thank you! Your dish has been added to the shared list.", "success");
    potluckForm.reset();
    await refreshPotluck();
  } catch (error) { report(potluckForm, error.message, "error"); }
  finally { busy(potluckForm, false); }
});
