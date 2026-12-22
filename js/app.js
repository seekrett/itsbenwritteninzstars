"use strict";

const config = window.WEDDING;
const $ = (selector, root = document) => root.querySelector(selector);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const safeHttps = (url) => {
  try { const parsed = new URL(url); return parsed.protocol === "https:" ? parsed.href : ""; }
  catch { return ""; }
};

// Populate text safely rather than inserting untrusted HTML.
document.querySelectorAll("[data-bind]").forEach(node => {
  const value = node.dataset.bind.split(".").reduce((obj, key) => obj?.[key], config);
  node.textContent = value ?? "";
});
document.title = `${config.couple.names} | Our Wedding`;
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
config.schedule.forEach(item => {
  const li = make("li");
  li.append(make("span", item.time, "timeline-time"), make("span", item.title, "timeline-title"));
  $("#schedule").append(li);
});
for (let i = 1; i <= config.event.maxPartySize; i++) {
  const option = make("option", String(i));
  option.value = String(i);
  $("#guest-count").append(option);
}
config.categories.forEach(category => {
  const entry = make("div", null, "food-item");
  const content = make("div");
  content.append(make("strong", category.name), make("p", category.note));
  entry.append(make("span", "✿", "food-icon"), content);
  $("#food-list").append(entry);
  const option = make("option", category.name);
  option.value = category.name;
  $("#category").append(option);
});
if (config.plannedDishes.length) {
  $("#claimed-wrap").hidden = false;
  config.plannedDishes.forEach(dish => $("#claimed-dishes").append(make("li", dish)));
}
config.registry.forEach(item => {
  const url = safeHttps(item.url);
  const card = make(url ? "a" : "div", null, "registry-card");
  if (url) {
    card.href = url;
    card.target = "_blank";
    card.rel = "noopener noreferrer";
  }
  card.append(make("span", "✧", "registry-icon"), make("h3", item.name), make("p", item.description),
    make("span", url ? "View registry ↗" : "Link coming soon", "inline-link"));
  $("#registry-links").append(card);
});
config.faq.forEach(item => {
  const details = make("details");
  details.append(make("summary", item.question), make("p", item.answer));
  $("#faq-list").append(details);
});

// Envelope and accessibility.
const welcome = $("#welcome");
const invitation = $("#invitation");
const openButton = $("#open-envelope");
let opening = false;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function openInvitation() {
  if (opening || welcome.hidden) return;
  opening = true;
  openButton.disabled = true;
  welcome.classList.add("opening");
  if (!reducedMotion.matches) await delay(1250);
  welcome.hidden = true;
  invitation.hidden = false;
  window.scrollTo(0, 0);
  $("#hero-heading").focus({ preventScroll: true });
  opening = false;
  revealSections();
}
openButton.addEventListener("click", openInvitation);
$("#close-invitation").addEventListener("click", () => {
  invitation.hidden = true;
  welcome.hidden = false;
  welcome.classList.remove("opening");
  openButton.disabled = false;
  window.scrollTo(0, 0);
  openButton.focus({ preventScroll: true });
});
let observer;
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

// Hide and disable attending-only fields if a guest declines.
const rsvp = $("#rsvp-form");
const attending = $("#attending-fields");
function updateAttendance() {
  const yes = $('input[name="attendance"]:checked', rsvp)?.value === "Yes";
  attending.hidden = !yes;
  attending.querySelectorAll("input, select, textarea").forEach(node => { node.disabled = !yes; });
}
rsvp.addEventListener("change", updateAttendance);
updateAttendance();

function connectForm(form, endpoint, successText) {
  const status = $(".form-status", form);
  const submit = $('button[type="submit"]', form);
  const url = safeHttps(endpoint);
  function report(message, type) {
    status.textContent = message;
    status.dataset.type = type;
  }
  if (!url) report("Preview only — submissions are not enabled yet.", "notice");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!url) {
      report("Nothing was sent. The couple has not connected this form yet.", "notice");
      return;
    }
    if (submit.disabled) return;
    submit.disabled = true;
    report("Sending…", "notice");
    try {
      const response = await fetch(url, {
        method: "POST", body: new FormData(form), headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("Submission failed");
      report(successText, "success");
      form.reset();
      if (form === rsvp) updateAttendance();
    } catch {
      report("We couldn't send your response. Please try again or contact the couple.", "error");
    } finally {
      submit.disabled = false;
    }
  });
}
connectForm(rsvp, config.forms.rsvpEndpoint, "Thank you! Your RSVP has been received.");
connectForm($("#potluck-form"), config.forms.potluckEndpoint, "Thank you! Your dish sign-up has been received.");
