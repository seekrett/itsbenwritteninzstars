# Lavender & sage wedding invitation

A responsive, static wedding website with an animated envelope, invitation, ceremony details, RSVP, potluck sign-up, registry and FAQ.

## Preview locally

No npm installation, framework, or build is required. From this folder:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000 and click/tap the wax seal. You can also open index.html directly for the visual preview.

## Customize

Edit **js/config.js** first. Replace the example names, initials, date, venue, address, ceremony schedule, RSVP deadline, dress code, FAQs, registry link and contact email. Empty registry and directions URLs intentionally show no active link. Update the example schedule and guest limit to match your invitations.

- **index.html**: invitation structure, wording, and form inputs.
- **css/styles.css**: colors, typography, transitions, layout and mobile styling. The palette is at the top.
- **js/config.js**: your wedding's information and public form endpoints.
- **js/app.js**: envelope interaction, data binding, FAQ, form handling and reveal animations.
- **.nojekyll**: tells GitHub Pages to serve the static files without Jekyll.

## Make RSVP and potluck submissions work

GitHub Pages serves static files; it cannot receive or save guest submissions itself. This template uses a configurable external form endpoint and deliberately does not pretend to save responses while it is unconfigured.

One option is Formspree (https://formspree.io/):

1. Create two forms in your account, one for RSVP and one for potluck.
2. Copy the HTTPS form endpoint for each.
3. Paste the endpoints into `forms.rsvpEndpoint` and `forms.potluckEndpoint` in js/config.js.
4. Confirm the service allows cross-origin AJAX requests from your published domain, and test both forms with sample data.
5. Check submissions in your provider's private dashboard; export to a spreadsheet if supported.

The RSVP form collects name, email, acceptance/decline, attending party size, other guest names, dietary restrictions and an optional note. The potluck form collects name, email, category, dish, servings, allergens and notes. The website does not yet offer live dish availability or prevent duplicate submissions. You can maintain the public `plannedDishes` array manually with dish names only. If you need automatic shared dish availability, add a database and server-side endpoint with access controls.

The endpoints are public URLs, not secrets. Never place API keys, guest contact information, RSVP records or sensitive details in this repository. Configure your provider's spam protection and access settings, and test confirmation and failure handling before sending invitations.

## Publish to GitHub Pages

1. Create a new GitHub repository (for example, `wedding-invitation`).
2. Copy all the files and folders in this directory into the root of the repository, including .nojekyll. Commit and push to `main`.
3. In repository Settings → Pages, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. GitHub will display the published URL. A project site typically uses `https://USERNAME.github.io/wedding-invitation/`.

Official setup instructions: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

GitHub Pages is public. The sealed envelope is a visual interaction, not a security control. The noindex meta tag asks compliant search engines not to index the invitation but does not prevent access. Keep any sensitive venue/guest information in a private channel.

## Before sharing

- Replace every sample wedding detail and check the spelling of both names.
- Connect and test both forms from the published URL.
- Verify registry and directions links.
- Test on a real phone and computer; check keyboard navigation and reduced-motion settings.
- Confirm the venue, dietary arrangements, and potluck expectations with guests.
