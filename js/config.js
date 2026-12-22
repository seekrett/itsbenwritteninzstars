/* Make this invitation yours. All example content below is editable.
   Never place API secrets or private guest information in this public file. */
window.WEDDING = {
  couple: {
    first: "Benjamin",
    second: "Zephyr",
    names: "Benjamin & Zephyr",
    initials: "B · Z"
  },
  event: {
    date: "Friday, January 29, 2027",
    time: "6:00 PM",
    location: "Pennsylvania",
    venue: "Our wedding venue",
    address: "Venue address to be announced",
    directionsUrl: "", // Paste the venue's HTTPS map link.
    attire: "Garden cocktail attire",
    attireNote: "Soft, romantic colors and comfortable shoes encouraged.",
    rsvpDeadline: "May 15, 2027",
    maxPartySize: 4,
    contactEmail: "" // e.g. a wedding-specific email address
  },
  schedule: [
    { time: "3:30 PM", title: "Guest arrival" },
    { time: "4:00 PM", title: "Ceremony" },
    { time: "4:45 PM", title: "Photos & refreshments" },
    { time: "5:30 PM", title: "Dinner & celebration" }
  ],
  categories: [
    { name: "Appetizers", note: "Small bites and starters" },
    { name: "Main dishes", note: "A favorite family recipe" },
    { name: "Sides & salads", note: "Something fresh or comforting" },
    { name: "Desserts", note: "A little something sweet" },
    { name: "Drinks", note: "Refreshing sips for everyone" },
    { name: "Other", note: "Something special to share" }
  ],
  // Optional manually updated public list. Do not include guest contact info.
  plannedDishes: [],
  registry: [
    { name: "Our wedding registry", description: "A few wishes for our home together", url: "" }
  ],
  faq: [
    { question: "Can I bring a plus-one?", answer: "Please follow the names and guest count on your invitation. Contact us if you're unsure." },
    { question: "What if I have dietary restrictions?", answer: "Please include any restrictions or allergies in your RSVP so we can plan accordingly." },
    { question: "Do I have to bring a potluck dish?", answer: "No! Contributions are entirely optional. Your company is more than enough." },
    { question: "Where should I park?", answer: "Parking and arrival information will be updated once the venue is confirmed." }
  ],
  forms: {
    // GitHub Pages has no server. Create TWO forms on Formspree (or a compatible
    // service) and paste their HTTPS submission endpoints below.
    // Empty URLs intentionally disable actual submission.
    rsvpEndpoint: "",
    potluckEndpoint: ""
  }
};
