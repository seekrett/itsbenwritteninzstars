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
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let opening = false;
let claim = null;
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
    location.replace("/");
    throw new Error("Please unlock the invitation again.");
  }
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Something went wrong. Please check your entries and try again.");
  return data;
}

function populate(config, arrivals) {
  document.querySelectorAll("[data-bind]").forEach(node => {
    const value = node.dataset.bind.split(".").reduce((obj, key) => obj?.[key], config);
    node.textContent = value ?? "";
  });
  document.title = `${config.couple.names} | Our Wedding`;
  const [start, reception] = arrivals;
  $("#hero-date").textContent = `${config.event.date} at ${start.time}`;
  $("#arrival-time").textContent = `${start.time} – ${start.title.toLowerCase()}`;
  $("#arrival-room").textContent = start.room;
  const receptionRoom = $("#reception-room");
  receptionRoom.textContent = reception ? `Reception is at ${reception.room}` : "";
  receptionRoom.hidden = !reception;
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

unlockForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (opening) return;
  opening = true;
  busy(unlockForm, true);
  report(unlockForm, "Finding your invitation…");
  try {
    const data = await api("unlock", {
      first_name: $("#first-name").value, last_name: $("#last-name").value
    }, {login: true});
    populate(data.invitation, data.arrivals);
    prepareRSVP(data);
    if (!reducedMotion.matches) {
      const envelope = $(".envelope");
      envelope.scrollIntoView({block: "center", behavior: "instant"});
      welcome.classList.add("opening");
      const animations = $(".envelope-letter").getAnimations?.() ?? [];
      await Promise.allSettled(animations.map(animation => animation.finished));
    }
    welcome.hidden = true;
    invitation.hidden = false;
    window.scrollTo({top: 0, behavior: "instant"});
    $("#hero-heading").focus({preventScroll: true});
    revealSections();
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
    location.replace("/");
  } catch {
    button.disabled = false;
    alert("Could not lock the invitation. Please try again or close this browser tab.");
  }
});
// A restored browser-history page must not expose a previously unlocked document.
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });

const rsvp = $("#rsvp-form");
const rsvpPanel = $("#rsvp-panel");
const confirmation = $("#rsvp-confirmation");

function showReceipt(data, previous = false) {
  claim = null;
  rsvpPanel.hidden = true;
  $("#rsvp-heading").textContent = "Your RSVP";
  $("#rsvp-instructions").hidden = true;
  $("#rsvp-link-label").textContent = "View RSVP confirmation";
  confirmation.hidden = false;
  const parts = ["Thank you for replying!"];
  parts.push(`Reception: ${data.reception} attending.`);
  if (!$("#ceremony-invitation").hidden) {
    parts.push(data.ceremony === null ? "Your earlier RSVP did not record ceremony attendance." : `Ceremony: ${data.ceremony} attending.`);
  }
  $("#rsvp-receipt").textContent = parts.join(" ");
  if (!previous) {
    $("#rsvp-confirmation-heading").focus();
    celebrateRSVP();
  }
}

function celebrateRSVP() {
  if (reducedMotion.matches || !Element.prototype.animate) return;
  const confetti = make("div", null, "rsvp-confetti");
  confetti.setAttribute("aria-hidden", "true");
  confirmation.append(confetti);
  const {width, height} = confetti.getBoundingClientRect();
  const colors = ["#9d74b3", "#789969", "#bb8b41", "#d88ca1"];
  const animations = [];
  for (let index = 0; index < 32; index++) {
    const piece = make("span");
    confetti.append(piece);
    const spread = (Math.random() - 0.5) * width * 0.95;
    const rise = height * (0.15 + Math.random() * 0.2);
    const spin = 120 + Math.random() * 360;
    const backgroundColor = colors[index % colors.length];
    animations.push(piece.animate([
      {transform: "scale(0.3)", opacity: 0, backgroundColor},
      {transform: `translate(${spread * 0.55}px, ${-rise}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.35, backgroundColor},
      {transform: `translate(${spread}px, ${height * 0.6}px) rotate(${spin}deg)`, opacity: 0, backgroundColor}
    ], {duration: 800 + Math.random() * 450, delay: Math.random() * 130, fill: "both"}).finished);
  }
  Promise.allSettled(animations).then(() => confetti.remove());
}

function seatRow(index, primaryName, ceremony) {
  const field = make("fieldset", null, "guest-seat");
  const seatLabel = index === 0 ? primaryName : "Guest " + (index + 1);
  const legend = make("legend", seatLabel);
  const name = make("input");
  name.dataset.seatName = "";
  name.maxLength = 160;
  name.autocomplete = "off";
  name.id = "seat-name-" + (index + 1);
  field.append(legend);
  if (index === 0) {
    name.type = "hidden";
    name.value = primaryName;
  } else {
    const label = make("label", "Full name for " + seatLabel.toLowerCase());
    label.htmlFor = name.id;
    name.addEventListener("input", () => {
      legend.textContent = name.value.trim() || seatLabel;
    });
    field.append(label);
  }
  field.append(name);
  const choices = ceremony ? [["ceremony", "Wedding ceremony"]] : [];
  choices.push(["reception", "Reception"], ["decline", "Unable to attend"]);
  const inputs = choices.map(([value, text]) => {
    const label = make("label", null, "event-choice");
    const box = make("input");
    box.type = "checkbox";
    box.value = value;
    label.append(box, text);
    field.append(label);
    return box;
  });
  function update(changed) {
    if (changed?.checked) {
      for (const box of inputs) {
        if (box !== changed && (box.value === "decline" || changed.value === "decline")) box.checked = false;
      }
    }
    inputs[0].setCustomValidity(inputs.some(box => box.checked) ? "" : "Please choose attendance for this guest.");
    name.required = index > 0 && inputs.some(box => box.checked && box.value !== "decline");
  }
  inputs.forEach(box => box.addEventListener("change", () => update(box)));
  update();
  return field;
}

function prepareRSVP(data) {
  $("#ceremony-invitation").hidden = !data.ceremony;
  for (const key of ["time", "venue", "address", "note"]) {
    const detail = $("#ceremony-" + key);
    if (detail) detail.textContent = data.ceremony?.[key] ?? "";
  }
  if (data.receipt) { showReceipt(data.receipt, true); return; }
  claim = data.claim;
  $("#reserved-seats").textContent = `${data.name}, we reserved ${data.seats} ${data.seats === 1 ? "seat" : "seats"} for your invitation.`;
  for (let i = 0; i < data.seats; i++) $("#guest-seats").append(seatRow(i, data.name, data.ceremony));
  rsvpPanel.hidden = false;
}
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
    name: $("[data-seat-name]", field).value,
    reception: $('input[value="reception"]', field).checked,
    ceremony: $('input[value="ceremony"]', field)?.checked ?? false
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
    const scrollTop = list.scrollTop;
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
    list.scrollTop = scrollTop;
    if (data.categories.includes(old)) select.value = old;
    report($("#potluck-board-status"), "Updated just now.");
  } catch (error) { report($("#potluck-board-status"), "Couldn't refresh dishes. Please try again.", "error"); }
  finally { refreshing = false; }
}
$("#toggle-potluck-list")?.addEventListener("click", event => {
  const button = event.currentTarget;
  button.setAttribute("aria-expanded", button.getAttribute("aria-expanded") !== "true");
});
$("#refresh-potluck")?.addEventListener("click", refreshPotluck);
potluckForm?.addEventListener("submit", async event => {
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
