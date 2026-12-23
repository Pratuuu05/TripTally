"use strict";

/* 1. Page state */

const $ = (selector) => document.querySelector(selector);
const tripForm = $("#trip-form");
const expenseForm = $("#expense-form");

let currentTrip = null;
let expenses = [];
let currentTripId = null;
let expensesReady = false;
let apiBusy = false;
let tripSaveUncertain = false;
let savedTrips = [];
let activitySelections = {};
let activityPlanKey = "";

const expandedDays = new Set();
const oneDay = 24 * 60 * 60 * 1000;

const categories = [
  { key: "transport", label: "Transport", percent: 30, color: "#194747" },
  { key: "stay", label: "Stay", percent: 30, color: "#5d8b83" },
  { key: "food", label: "Food", percent: 15, color: "#a1bf86" },
  { key: "activities", label: "Activities", percent: 10, color: "#dba06c" },
  { key: "other", label: "Other", percent: 5, color: "#b5bcb8" },
  { key: "buffer", label: "Emergency buffer", percent: 10, color: "#c4ef88" }
];

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

/* 2. Money and date helpers */

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatMoney(paise) {
  return currency.format(paise / 100);
}

function toPaise(value) {
  const text = String(value).trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter an amount with at most two decimal places.");
  }

  const [rupees, fraction = ""] = text.split(".");
  const amount =
    Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 1000000000
  ) {
    throw new Error("Enter an amount between ₹0.01 and ₹1 crore.");
  }

  return amount;
}

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function dateTimestamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);

  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return NaN;
  }

  return date.getTime();
}

function displayDate(timestamp) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(timestamp));
}

function normalise(value) {
  return value.trim().toLowerCase();
}

function totalSpent() {
  return expenses.reduce((sum, expense) => sum + expense.amount, 0);
}

/* 3. Curated Goa activities */

function option(title, description, map = null) {
  return { title, description, map };
}

function slot(time, ...options) {
  return { time, options };
}

const goaThemes = [
  {
    title: "North Goa: heritage and coast",
    slots: [
      slot(
        "Morning",
        option(
          "Visit Fort Aguada",
          "Check visitor access and opening hours before leaving.",
          "Fort Aguada Goa"
        ),
        option(
          "A relaxed morning in Candolim",
          "Choose a slower beachside morning instead.",
          "Candolim Beach Goa"
        )
      ),
      slot(
        "Afternoon",
        option(
          "Lunch in Candolim",
          "Choose a meal within your food budget and allow time to rest.",
          "Restaurants Candolim Goa"
        ),
        option(
          "Return to your accommodation",
          "Take a longer break before your evening plans."
        )
      ),
      slot(
        "Evening",
        option(
          "Sunset at Candolim Beach",
          "Plan a beach walk if weather and local conditions allow.",
          "Candolim Beach Goa"
        ),
        option(
          "Dinner near your stay",
          "Keep the evening flexible and reduce extra travel."
        )
      )
    ]
  },
  {
    title: "Panaji: neighbourhoods and food",
    slots: [
      slot(
        "Morning",
        option(
          "Explore Fontainhas",
          "Walk through the neighbourhood and respect residents' privacy.",
          "Fontainhas Panaji Goa"
        ),
        option(
          "Breakfast in Panaji",
          "Start slowly with breakfast and a short walk.",
          "Breakfast Panaji Goa"
        )
      ),
      slot(
        "Afternoon",
        option(
          "Try a local lunch",
          "Choose a meal that fits your preferences and remaining budget.",
          "Restaurants Panaji Goa"
        ),
        option(
          "A café break",
          "Keep the afternoon flexible with a café stop.",
          "Cafes Panaji Goa"
        )
      ),
      slot(
        "Evening",
        option(
          "Panaji waterfront walk",
          "Allow time for the journey back to your accommodation.",
          "Mandovi waterfront Panaji Goa"
        ),
        option(
          "A quiet evening in",
          "Rest instead of adding another outing."
        )
      )
    ]
  },
  {
    title: "Old Goa: a heritage day",
    slots: [
      slot(
        "Morning",
        option(
          "Explore Old Goa",
          "Check current access and visitor guidance before your visit.",
          "Old Goa churches"
        ),
        option(
          "Take a rest morning",
          "Skip the early outing and start at a slower pace."
        )
      ),
      slot(
        "Afternoon",
        option(
          "Lunch before returning",
          "Allow time for a meal and your return transfer.",
          "Restaurants Old Goa"
        ),
        option(
          "Return early and relax",
          "Leave the afternoon open."
        )
      ),
      slot(
        "Evening",
        option(
          "Dinner near your stay",
          "Choose somewhere nearby and review today's expenses."
        ),
        option(
          "Rest and plan tomorrow",
          "Keep the evening free."
        )
      )
    ]
  }
];

function getDayTheme(index) {
  if (currentTrip.days === 1) {
    return {
      title: "Your one-day visit",
      slots: [
        slot(
          "Arrival",
          option(
            "Confirm your available time",
            "Arrival and departure timings are needed for a realistic route."
          )
        ),
        slot(
          "Free time",
          option(
            "Choose one nearby experience",
            "Keep the outing close to your arrival point."
          )
        ),
        slot(
          "Departure",
          option(
            "Allow time for your return",
            "Leave time for transfers and departure formalities."
          )
        )
      ]
    };
  }

  if (index === 0) {
    return {
      title: "Arrive and settle in",
      slots: [
        slot(
          "Arrival",
          option(
            "Transfer to your accommodation",
            "Arrange the transfer around your actual arrival time."
          )
        ),
        slot(
          "Check-in",
          option(
            "Check in and take a break",
            "Confirm the property's check-in time."
          )
        ),
        slot(
          "Free time",
          option(
            "Explore near your stay",
            "Only add an outing if your arrival time and energy allow."
          )
        )
      ]
    };
  }

  if (index === currentTrip.days - 1) {
    return {
      title: "Check out and head home",
      slots: [
        slot(
          "Check-out",
          option(
            "Pack and settle bills",
            "Check departure details and record final expenses."
          )
        ),
        slot(
          "Transfer",
          option(
            "Travel to your departure point",
            "Allow for traffic and check-in requirements."
          )
        ),
        slot(
          "Departure",
          option(
            "Begin your return journey",
            "Follow your confirmed ticket timing."
          )
        )
      ]
    };
  }

  if (index - 1 < goaThemes.length) {
    return goaThemes[index - 1];
  }

  return {
    title: "A flexible day",
    slots: [
      slot(
        "Morning",
        option(
          "A slow start",
          "Leave time for breakfast and rest."
        )
      ),
      slot(
        "Afternoon",
        option(
          "Choose your own outing",
          "More curated activities have not been added for this day yet."
        )
      ),
      slot(
        "Evening",
        option(
          "Review tomorrow's plans",
          "Check your remaining money before optional activities."
        )
      )
    ]
  };
}

/* 4. Dates and overview validation */

const today = localDateString(new Date());

$("#start-date").min = today;
$("#end-date").min = today;

$("#start-date").addEventListener("change", () => {
  $("#end-date").min = $("#start-date").value || today;
});

$("#planning-notice").textContent =
  "Create an overview, then save your trip to record expenses. " +
  "Goa activities are curated suggestions, and the AI planner works for any destination. Bookings and payments are not connected.";

function tripRequest(trip) {
  return {
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    travellers: trip.travellers,
    budgetPaise: trip.budget,
    travelStyle: trip.travelStyle
  };
}

function readTripForm() {
  const fields = tripForm.elements;
  const origin = fields.origin.value.trim();
  const destination = fields.destination.value.trim();
  const startDate = fields.startDate.value;
  const endDate = fields.endDate.value;
  const travellers = Number(fields.travellers.value);
  const budget = toPaise(fields.budget.value);
  const travelStyle = fields.travelStyle.value;

  const start = dateTimestamp(startDate);
  const end = dateTimestamp(endDate);
  const days = Math.round((end - start) / oneDay) + 1;

  if (
    !origin ||
    !destination ||
    origin.length > 100 ||
    destination.length > 100
  ) {
    throw new Error(
      "Enter a departure city and destination of up to 100 characters."
    );
  }

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error("Choose valid travel dates.");
  }

  if (startDate < localDateString(new Date())) {
    throw new Error("Your start date cannot be in the past.");
  }

  if (days < 1 || days > 30) {
    throw new Error(
      "Choose an end date on or after the start date, within 30 days."
    );
  }

  if (
    !Number.isInteger(travellers) ||
    travellers < 1 ||
    travellers > 20
  ) {
    throw new Error("Enter between 1 and 20 travellers.");
  }

  if (budget < 100) {
    throw new Error("The trip budget must be at least ₹1.");
  }

  if (
    !["balanced", "relaxed", "adventure", "culture"].includes(travelStyle)
  ) {
    throw new Error("Choose a valid travel style.");
  }

  return {
    origin,
    destination,
    startDate,
    endDate,
    travellers,
    budget,
    days,
    travelStyle
  };
}

function formMatchesOverview() {
  if (!currentTrip) return false;

  const fields = tripForm.elements;

  try {
    return (
      fields.origin.value.trim() === currentTrip.origin &&
      fields.destination.value.trim() === currentTrip.destination &&
      fields.startDate.value === currentTrip.startDate &&
      fields.endDate.value === currentTrip.endDate &&
      Number(fields.travellers.value) === currentTrip.travellers &&
      toPaise(fields.budget.value) === currentTrip.budget &&
      fields.travelStyle.value === currentTrip.travelStyle
    );
  } catch {
    return false;
  }
}

/* 5. Create or update a draft overview */

tripForm.addEventListener("submit", (event) => {
  event.preventDefault();

  if (apiBusy || !tripForm.reportValidity()) return;

  try {
    const nextTrip = readTripForm();
    const changed =
      !currentTrip ||
      JSON.stringify(tripRequest(nextTrip)) !==
        JSON.stringify(tripRequest(currentTrip));

    const previousId = currentTripId;

    if (changed) {
      currentTripId = null;
      expenses = [];
      expensesReady = false;
      expenseForm.reset();
      savedTripSelect.value = "";
    }

    currentTrip = nextTrip;

    renderTrip();
    renderBudget();
    renderExpenses();
    updateControls();

    $("#plan-button").textContent = "Update trip overview";

    $("#planning-notice").textContent =
      "Overview updated. Allocations are targets, not live prices. " +
      "Activity edits stay in this page only.";

    databaseStatus.textContent =
      currentTripId !== null
        ? "Viewing saved trip #" +
          currentTripId +
          ". Expenses save to this trip."
        : (previousId !== null
            ? "New draft created. Trip #" +
              previousId +
              " and its saved expenses remain in the dropdown. "
            : "Your overview is a draft. ") +
          "Click Save as new trip before adding expenses.";
  } catch (error) {
    $("#planning-notice").textContent = error.message;
  }
});

/* 6. Compact itinerary cards */

function renderTrip() {
  const content = $("#itinerary-content");

  const newKey = JSON.stringify([
    normalise(currentTrip.origin),
    normalise(currentTrip.destination),
    currentTrip.startDate,
    currentTrip.endDate,
    currentTrip.travellers
  ]);

  if (newKey === activityPlanKey) {
    expandedDays.clear();

    content.querySelectorAll(".itinerary-day[open]").forEach((day) => {
      expandedDays.add(Number(day.dataset.dayIndex));
    });
  } else {
    activitySelections = {};
    expandedDays.clear();
    activityPlanKey = newKey;
  }

  $("#overview-heading").textContent =
    `${currentTrip.days} ${currentTrip.days === 1 ? "day" : "days"} ` +
    `in ${currentTrip.destination}`;

  const start = dateTimestamp(currentTrip.startDate);
  const end = dateTimestamp(currentTrip.endDate);

  $("#trip-subtitle").textContent =
    `${currentTrip.origin} to ${currentTrip.destination} · ` +
    `${currentTrip.travellers} traveller(s) · ` +
    `${displayDate(start)} – ${displayDate(end)}`;

  content.replaceChildren();

  if (normalise(currentTrip.destination) !== "goa") {
    $("#trip-status").textContent = "Activities coming soon";

    content.append(
      element(
        "p",
        "helper-text",
        `Curated activities for ${currentTrip.destination} are not available yet. ` +
          "Your budget and expense tracker still work. " +
          "Use the AI planner below for a day-by-day plan."
      )
    );

    return;
  }

  $("#trip-status").textContent = "Suggested Goa itinerary";

  content.append(
    element(
      "p",
      "itinerary-notice",
      "Open a day to edit its activities. These are curated suggestions, " +
        "not confirmed plans. Check opening hours, weather and travel distances. " +
        "Hotel location and live costs are not connected."
    )
  );

  for (let dayIndex = 0; dayIndex < currentTrip.days; dayIndex++) {
    const theme = getDayTheme(dayIndex);

    theme.slots.forEach((item, slotIndex) => {
      const key = `${dayIndex}-${slotIndex}`;

      if (!activitySelections[key]) {
        activitySelections[key] = {
          optionIndex: 0,
          skipped: false
        };
      }
    });

    const day = element("details", "itinerary-day");
    day.dataset.dayIndex = dayIndex;
    day.open = expandedDays.has(dayIndex);

    const summary = element("summary", "day-summary");
    const heading = element("div", "day-heading");
    const headingText = element("div");

    headingText.append(
      element(
        "p",
        "helper-text",
        displayDate(start + dayIndex * oneDay)
      ),
      element("h4", "", theme.title)
    );

    const activeCount = theme.slots.filter((item, slotIndex) => {
      return !activitySelections[`${dayIndex}-${slotIndex}`].skipped;
    }).length;

    headingText.append(
      element(
        "span",
        "day-meta",
        `${activeCount} of ${theme.slots.length} activities planned`
      )
    );

    const editLabel = element("span", "day-edit-label");
    editLabel.setAttribute("aria-hidden", "true");

    heading.append(
      element(
        "span",
        "day-number",
        String(dayIndex + 1).padStart(2, "0")
      ),
      headingText
    );

    summary.append(heading, editLabel);
    day.append(summary);

    theme.slots.forEach((item, slotIndex) => {
      const key = `${dayIndex}-${slotIndex}`;
      const state = activitySelections[key];
      const activity = item.options[state.optionIndex];

      const card = element(
        "div",
        `activity-card${state.skipped ? " is-skipped" : ""}`
      );

      card.append(
        element("span", "activity-time", item.time),
        element(
          "h5",
          "",
          activity.title + (state.skipped ? " — skipped" : "")
        ),
        element(
          "p",
          "",
          state.skipped
            ? "This slot is free. Restore the activity whenever you like."
            : activity.description
        )
      );

      const actions = element("div", "activity-actions");

      if (activity.map && !state.skipped) {
        const link = element("a", "", "View on map");

        link.href =
          "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(activity.map);

        link.target = "_blank";
        link.rel = "noopener";
        link.setAttribute(
          "aria-label",
          `Find ${activity.title} on Google Maps`
        );

        actions.append(link);
      }

      if (item.options.length > 1 && !state.skipped) {
        const replace = element("button", "", "Replace");
        replace.type = "button";
        replace.dataset.action = `replace-${key}`;

        replace.setAttribute(
          "aria-label",
          `Replace ${item.time} activity on day ${dayIndex + 1}`
        );

        replace.addEventListener("click", () => {
          state.optionIndex =
            (state.optionIndex + 1) % item.options.length;

          renderTrip();
          $(`[data-action="replace-${key}"]`)?.focus();

          $("#action-status").textContent =
            `Activity replaced with ${item.options[state.optionIndex].title}.`;
        });

        actions.append(replace);
      }

      const skip = element(
        "button",
        "",
        state.skipped ? "Restore" : "Skip"
      );

      skip.type = "button";
      skip.dataset.action = `skip-${key}`;

      skip.setAttribute(
        "aria-label",
        `${state.skipped ? "Restore" : "Skip"} ` +
          `${item.time} activity on day ${dayIndex + 1}`
      );

      skip.addEventListener("click", () => {
        state.skipped = !state.skipped;

        renderTrip();
        $(`[data-action="skip-${key}"]`)?.focus();

        $("#action-status").textContent = state.skipped
          ? "Activity skipped."
          : "Activity restored.";
      });

      actions.append(skip);
      card.append(actions);
      day.append(card);
    });

    content.append(day);
  }
}

/* 7. Budget allocation and warnings */

function getAllocations() {
  let allocated = 0;

  return categories.map((category, index) => {
    const amount =
      index === categories.length - 1
        ? currentTrip.budget - allocated
        : Math.floor(currentTrip.budget * category.percent / 100);

    allocated += amount;

    return { ...category, amount };
  });
}

function renderBudget() {
  const spent = totalSpent();
  const remaining = currentTrip.budget - spent;

  $("#total-budget").textContent = formatMoney(currentTrip.budget);
  $("#total-spent").textContent = formatMoney(spent);
  $("#remaining-budget").textContent = formatMoney(remaining);

  const allocation = $("#budget-allocation");
  const bar = $("#budget-bar");

  allocation.replaceChildren();
  bar.replaceChildren();
  bar.hidden = false;
  bar.setAttribute("aria-hidden", "true");

  const warnings = [];

  getAllocations().forEach((category) => {
    const segment = element("span");
    segment.style.flexGrow = category.amount;
    segment.style.flexBasis = "0";
    segment.style.background = category.color;
    bar.append(segment);

    const row = element("div", "allocation-row");

    row.append(
      element(
        "span",
        "",
        `${category.label} · ${category.percent}%`
      ),
      element("strong", "", formatMoney(category.amount))
    );

    allocation.append(row);

    if (category.key !== "buffer") {
      const used = expenses
        .filter((expense) => expense.category === category.key)
        .reduce((sum, expense) => sum + expense.amount, 0);

      if (used > category.amount) {
        warnings.push(
          `${category.label} is ${formatMoney(used - category.amount)} ` +
            "over its allocation."
        );
      }
    }
  });

  if (remaining < 0) {
    warnings.unshift(
      `You are ${formatMoney(-remaining)} over your total budget.`
    );
  }

  $("#expense-notice").textContent = warnings.length
    ? warnings.join(" ")
    : "Remaining money = budget minus recorded spending. " +
      "It includes your unused buffer. Saved expenses belong to the selected trip.";
}

/* 8. Trip and expense controls */

const saveTripButton = element(
  "button",
  "primary-button",
  "Save as new trip"
);

saveTripButton.type = "button";
saveTripButton.id = "save-trip-button";
saveTripButton.style.marginTop = "16px";

const saveTripHelp = element(
  "p",
  "helper-text",
  "Save a new overview once. Each saved trip has its own expense list."
);

const savedTripLabel = element("label", "", "Open a saved trip");
savedTripLabel.htmlFor = "saved-trip-select";
savedTripLabel.style.display = "block";
savedTripLabel.style.marginTop = "20px";

const savedTripSelect = element("select");
savedTripSelect.id = "saved-trip-select";

const refreshTripsButton = element(
  "button",
  "primary-button",
  "Refresh saved trips"
);

refreshTripsButton.type = "button";
refreshTripsButton.id = "refresh-trips-button";
refreshTripsButton.style.marginTop = "10px";

const databaseStatus = element("p", "helper-text");
databaseStatus.id = "database-status";
databaseStatus.setAttribute("role", "status");
databaseStatus.style.marginTop = "10px";

tripForm.after(
  saveTripButton,
  saveTripHelp,
  savedTripLabel,
  savedTripSelect,
  refreshTripsButton,
  databaseStatus
);

const expenseContext = element("p", "helper-text");
expenseContext.id = "expense-context";
expenseContext.setAttribute("role", "status");
expenseForm.before(expenseContext);

const refreshExpensesButton = element(
  "button",
  "primary-button",
  "Refresh expenses"
);

refreshExpensesButton.type = "button";
refreshExpensesButton.id = "refresh-expenses-button";
refreshExpensesButton.style.marginTop = "12px";

expenseForm.after(refreshExpensesButton);

function updateControls() {
  const dirty = currentTrip && !formMatchesOverview();
  const canEditExpenses =
    currentTripId !== null && expensesReady && !dirty;

  tripForm.querySelectorAll("input, select, button").forEach((control) => {
    control.disabled = apiBusy;
  });

  expenseForm.querySelectorAll("input, select").forEach((control) => {
    control.disabled = apiBusy;
  });

  $("#expense-button").disabled = apiBusy || !canEditExpenses;

  $("#expense-list").querySelectorAll("button").forEach((button) => {
    button.disabled = apiBusy || !canEditExpenses;
  });

  saveTripButton.disabled =
    apiBusy ||
    !currentTrip ||
    dirty ||
    currentTripId !== null ||
    tripSaveUncertain;

  savedTripSelect.disabled = apiBusy;
  refreshTripsButton.disabled = apiBusy;
  refreshExpensesButton.disabled = apiBusy || currentTripId === null;

  tripForm.setAttribute("aria-busy", String(apiBusy));
  expenseForm.setAttribute("aria-busy", String(apiBusy));

  if (!currentTrip) {
    expenseContext.textContent =
      "Create and save a trip, or open a saved trip.";
  } else if (dirty) {
    expenseContext.textContent =
      "Trip details have changed. Click Update trip overview to apply them.";
  } else if (currentTripId === null) {
    expenseContext.textContent =
      "Save this trip before adding expenses.";
  } else if (!expensesReady) {
    expenseContext.textContent =
      "Use Refresh expenses to check trip #" +
      currentTripId +
      " before making another change.";
  } else {
    expenseContext.textContent =
      "Expenses for trip #" +
      currentTripId +
      " · " +
      currentTrip.destination +
      ". Each change is saved automatically.";
  }

  refreshAiControls();
}

function setBusy(value) {
  apiBusy = value;
  updateControls();
}

tripForm.addEventListener("input", updateControls);
tripForm.addEventListener("change", updateControls);

/* API helper: requests are not automatically retried. */

async function apiRequest(path, options = {}) {
  if (!["http:", "https:"].includes(window.location.protocol)) {
    throw new Error(
      "Open TripTally through http://127.0.0.1:8080/."
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs || 15000
  );

  try {
    const response = await fetch(path, {
      ...options,
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers || {})
      }
    });

    if (!response.ok) {
      let message = "Request failed (" + response.status + ").";

      if (response.status === 400) {
        message = "Check the entered details (400).";
      }

      if (response.status === 404) {
        message = "The requested trip or expense was not found (404).";
      }

      if (response.status >= 500) {
        message =
          "The backend returned an error (" + response.status + ").";
      }

      let serverMessage = "";

      try {
        serverMessage = (await response.json()).message || "";
      } catch {
        serverMessage = "";
      }

      if (serverMessage && [429, 502, 503].includes(response.status)) {
        message = serverMessage;
      }

      const error = new Error(message);
      error.status = response.status;
      throw error;
    }

    return response.status === 204
      ? null
      : await response.json();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        "The request timed out. Check the backend and refresh the saved data."
      );
    }

    if (error instanceof TypeError) {
      throw new Error(
        "Could not reach the backend. Check that Spring Boot is running."
      );
    }

    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function writeOptions(body) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

function uncertainWrite(error) {
  return !error.status || error.status >= 500;
}

function overviewFromSaved(trip) {
  if (
    !trip ||
    !Number.isSafeInteger(trip.id) ||
    trip.id <= 0 ||
    typeof trip.origin !== "string" ||
    typeof trip.destination !== "string" ||
    !Number.isSafeInteger(trip.budgetPaise) ||
    trip.budgetPaise < 100 ||
    trip.budgetPaise > 1000000000 ||
    !Number.isInteger(trip.travellers) ||
    trip.travellers < 1 ||
    trip.travellers > 20 ||
    !["balanced", "relaxed", "adventure", "culture"].includes(trip.travelStyle)
  ) {
    throw new Error("The backend returned invalid trip details.");
  }

  const days =
    Math.round(
      (dateTimestamp(trip.endDate) - dateTimestamp(trip.startDate)) /
        oneDay
    ) + 1;

  if (!Number.isFinite(days) || days < 1 || days > 30) {
    throw new Error("The saved trip contains invalid dates.");
  }

  return {
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    travellers: trip.travellers,
    budget: trip.budgetPaise,
    travelStyle: trip.travelStyle,
    days
  };
}

function expenseFromSaved(row) {
  if (
    !row ||
    !Number.isSafeInteger(row.id) ||
    row.id <= 0 ||
    typeof row.description !== "string" ||
    !categories.some(
      (category) =>
        category.key === row.category && category.key !== "buffer"
    ) ||
    !Number.isSafeInteger(row.amountPaise) ||
    row.amountPaise <= 0 ||
    row.amountPaise > 1000000000
  ) {
    throw new Error(
      "The backend returned invalid expense data. Refresh expenses."
    );
  }

  return {
    id: row.id,
    description: row.description,
    category: row.category,
    amount: row.amountPaise
  };
}

async function fetchExpenses(tripId) {
  const rows = await apiRequest(
    "/api/trips/" + tripId + "/expenses"
  );

  if (!Array.isArray(rows)) {
    throw new Error("The backend did not return an expense list.");
  }

  const items = rows.map(expenseFromSaved);

  if (
    !Number.isSafeInteger(
      items.reduce((sum, item) => sum + item.amount, 0)
    )
  ) {
    throw new Error(
      "The expense total is too large to display accurately."
    );
  }

  return items;
}

/* 9. Save and open trips */

function renderSavedTripOptions() {
  savedTripSelect.replaceChildren();

  const placeholder = element("option", "", "Choose a saved trip");
  placeholder.value = "";
  savedTripSelect.append(placeholder);

  savedTrips.forEach((trip) => {
    const item = element(
      "option",
      "",
      "#" + trip.id + " · " + trip.destination + " · " + trip.startDate
    );

    item.value = String(trip.id);
    savedTripSelect.append(item);
  });

  savedTripSelect.value =
    currentTripId === null ? "" : String(currentTripId);
}

async function refreshSavedTrips() {
  if (apiBusy) return;

  setBusy(true);
  databaseStatus.textContent = "Loading saved trips...";

  try {
    const trips = await apiRequest("/api/trips");

    if (!Array.isArray(trips)) {
      throw new Error("The backend did not return a trip list.");
    }

    trips.forEach(overviewFromSaved);
    savedTrips = trips;
    renderSavedTripOptions();

    const needsReview = tripSaveUncertain;
    tripSaveUncertain = false;

    databaseStatus.textContent = needsReview
      ? "Saved trips refreshed. Check the list before trying to save again."
      : trips.length
        ? "Choose a saved trip to load its overview and expenses."
        : "No saved trips yet. Create an overview and save it.";
  } catch (error) {
    databaseStatus.textContent =
      error.message + " Use Refresh saved trips to try again.";
  } finally {
    setBusy(false);
  }
}

function activateSavedTrip(
  trip,
  loadedExpenses,
  resetActivities = true
) {
  const overview = overviewFromSaved(trip);

  currentTrip = overview;
  currentTripId = trip.id;
  expenses = loadedExpenses;
  expensesReady = true;

  const fields = tripForm.elements;

  [
    "origin",
    "destination",
    "startDate",
    "endDate",
    "travellers",
    "travelStyle"
  ].forEach((key) => {
    fields[key].value = currentTrip[key];
  });

  fields.budget.value = currentTrip.budget / 100;
  $("#end-date").min = currentTrip.startDate;
  expenseForm.reset();

  if (resetActivities) {
    activityPlanKey = "";
    activitySelections = {};
    expandedDays.clear();
  }

  savedTripSelect.value = String(trip.id);

  renderTrip();
  renderBudget();
  renderExpenses();

  $("#plan-button").textContent = "Update trip overview";

  $("#planning-notice").textContent =
    "Saved trip #" +
    trip.id +
    " loaded. Changing its overview creates a new draft. " +
    "Activity edits stay in this page only.";
}

savedTripSelect.addEventListener("change", async () => {
  if (apiBusy) {
    savedTripSelect.value =
      currentTripId === null ? "" : String(currentTripId);
    return;
  }

  const previousValue =
    currentTripId === null ? "" : String(currentTripId);

  const tripId = Number(savedTripSelect.value);

  if (!Number.isSafeInteger(tripId) || tripId <= 0) {
    savedTripSelect.value = previousValue;
    return;
  }

  setBusy(true);

  databaseStatus.textContent =
    "Loading trip #" + tripId + " and its expenses...";

  try {
    const [trip, loadedExpenses] = await Promise.all([
      apiRequest("/api/trips/" + tripId),
      fetchExpenses(tripId)
    ]);

    activateSavedTrip(trip, loadedExpenses);

    databaseStatus.textContent =
      "Loaded trip #" +
      trip.id +
      " with " +
      loadedExpenses.length +
      " saved expense(s).";
  } catch (error) {
    savedTripSelect.value = previousValue;

    databaseStatus.textContent =
      error.message + " The displayed trip has been kept.";
  } finally {
    setBusy(false);
  }
});

saveTripButton.addEventListener("click", async () => {
  if (apiBusy || tripSaveUncertain) return;

  if (!currentTrip || !formMatchesOverview()) {
    databaseStatus.textContent =
      "Create or update the overview before saving.";
    return;
  }

  if (currentTripId !== null) {
    databaseStatus.textContent =
      "This trip is already saved as #" + currentTripId + ".";
    return;
  }

  setBusy(true);
  databaseStatus.textContent = "Saving your trip...";

  try {
    const saved = await apiRequest(
      "/api/trips",
      writeOptions(tripRequest(currentTrip))
    );

    overviewFromSaved(saved);

    savedTrips = savedTrips.filter((trip) => trip.id !== saved.id);
    savedTrips.push(saved);
    savedTrips.sort((a, b) => a.id - b.id);

    activateSavedTrip(saved, [], false);
    renderSavedTripOptions();

    databaseStatus.textContent =
      "Trip #" + saved.id + " saved. You can now add expenses.";
  } catch (error) {
    tripSaveUncertain = uncertainWrite(error);

    databaseStatus.textContent =
      error.message +
      (tripSaveUncertain
        ? " The save result is unknown. Refresh saved trips and check the list before trying again."
        : " Correct the overview and try again.");
  } finally {
    setBusy(false);
  }
});

refreshTripsButton.addEventListener("click", refreshSavedTrips);

/* 10. Save, reload and remove expenses */

async function refreshCurrentExpenses() {
  if (apiBusy || currentTripId === null) return;

  setBusy(true);
  $("#expense-notice").textContent = "Loading expenses...";

  try {
    expenses = await fetchExpenses(currentTripId);
    expensesReady = true;

    renderBudget();
    renderExpenses();

    $("#action-status").textContent = "Expenses refreshed.";
  } catch (error) {
    expensesReady = false;

    $("#expense-notice").textContent =
      error.message +
      " Showing the last loaded amounts. Use Refresh expenses to try again.";
  } finally {
    setBusy(false);
  }
}

refreshExpensesButton.addEventListener(
  "click",
  refreshCurrentExpenses
);

expenseForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (apiBusy) return;

  if (
    currentTripId === null ||
    !expensesReady ||
    !formMatchesOverview()
  ) {
    $("#expense-notice").textContent =
      "Open a saved trip and load its expenses first.";
    return;
  }

  if (!expenseForm.reportValidity()) return;

  const fields = expenseForm.elements;
  let request;

  try {
    const description = fields.description.value.trim();
    const category = fields.category.value;
    const amountPaise = toPaise(fields.amount.value);

    if (!description || description.length > 100) {
      throw new Error(
        "Enter a description of up to 100 characters."
      );
    }

    if (
      !categories.some(
        (item) => item.key === category && item.key !== "buffer"
      )
    ) {
      throw new Error("Choose a valid category.");
    }

    if (!Number.isSafeInteger(totalSpent() + amountPaise)) {
      throw new Error("The total amount is too large.");
    }

    request = { description, category, amountPaise };
  } catch (error) {
    $("#expense-notice").textContent = error.message;
    return;
  }

  const tripId = currentTripId;

  setBusy(true);
  $("#expense-notice").textContent = "Saving expense...";

  let saved = false;

  try {
    const result = await apiRequest(
      "/api/trips/" + tripId + "/expenses",
      writeOptions(request)
    );

    const expense = expenseFromSaved(result);

    expenses = expenses.filter((item) => item.id !== expense.id);
    expenses.push(expense);

    expenseForm.reset();
    renderBudget();
    renderExpenses();

    $("#action-status").textContent =
      "Expense saved to trip #" + tripId + ".";

    saved = true;
  } catch (error) {
    if (uncertainWrite(error)) expensesReady = false;

    $("#expense-notice").textContent =
      error.message +
      (!expensesReady
        ? " The save result is unknown. Refresh expenses and check the list before adding it again."
        : " Your entered details have been kept.");
  } finally {
    setBusy(false);
    if (saved) fields.description.focus();
  }
});

async function removeExpense(expenseId) {
  if (
    apiBusy ||
    currentTripId === null ||
    !expensesReady ||
    !formMatchesOverview()
  ) {
    return;
  }

  const tripId = currentTripId;

  setBusy(true);
  $("#expense-notice").textContent = "Removing expense...";

  try {
    await apiRequest(
      "/api/trips/" + tripId + "/expenses/" + expenseId,
      { method: "DELETE" }
    );

    expenses = expenses.filter((item) => item.id !== expenseId);

    renderBudget();
    renderExpenses();

    $("#action-status").textContent =
      "Expense removed from trip #" + tripId + ".";
  } catch (error) {
    if (error.status === 404) {
      expenses = expenses.filter((item) => item.id !== expenseId);

      renderBudget();
      renderExpenses();

      $("#action-status").textContent =
        "That expense is no longer in this trip.";
    } else {
      if (uncertainWrite(error)) expensesReady = false;

      $("#expense-notice").textContent =
        error.message +
        " The item is still shown. Refresh expenses to check its saved state.";
    }
  } finally {
    setBusy(false);
  }
}

function renderExpenses() {
  const list = $("#expense-list");

  list.replaceChildren();
  list.classList.toggle("expense-empty", expenses.length === 0);

  if (!expenses.length) {
    list.append(
      element(
        "p",
        "",
        currentTripId === null
          ? "Save or open a trip to record its expenses."
          : "No expenses saved for this trip yet."
      )
    );

    return;
  }

  expenses.forEach((expense) => {
    const row = element("div", "expense-row");
    const details = element("div", "expense-details");

    const category = categories.find(
      (item) => item.key === expense.category
    );

    details.append(
      element("strong", "", expense.description),
      element(
        "span",
        "helper-text",
        category ? category.label : expense.category
      )
    );

    const remove = element("button", "remove-button", "Remove");

    remove.type = "button";
    remove.dataset.expenseId = String(expense.id);
    remove.disabled = apiBusy || !expensesReady;

    remove.setAttribute(
      "aria-label",
      "Remove expense: " + expense.description
    );

    remove.addEventListener(
      "click",
      () => removeExpense(expense.id)
    );

    row.append(
      details,
      element("strong", "", formatMoney(expense.amount)),
      remove
    );

    list.append(row);
  });
}

/* 10b. AI itinerary, chat and delete trip */

const aiButton = $("#ai-generate");
const aiStatus = $("#ai-status");
const aiMessage = $("#ai-message");
const aiBox = $("#ai-itinerary");
let aiBusy = false;
let aiLoadedFor = null;

const deleteTripButton = element("button", "remove-button", "Delete this trip");
deleteTripButton.type = "button";
deleteTripButton.style.marginTop = "10px";
refreshTripsButton.after(deleteTripButton);

function setAiStatus(badge, message = "") {
  aiStatus.textContent = badge;
  aiMessage.textContent = message;
}

function clampRupees(value) {
  const number = Math.round(Number(value));
  return Number.isFinite(number)
    ? Math.min(Math.max(number, 0), 10000000)
    : 0;
}

function mapLink(query) {
  const link = element("a", "", "View on map");
  link.href =
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(query);
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

function renderAiItinerary(plan) {
  aiBox.replaceChildren();

  if (!plan || !Array.isArray(plan.days) || !plan.days.length) {
    aiBox.append(
      element("p", "helper-text", "No AI plan yet. Generate one for this trip.")
    );
    return;
  }

  let estimated = 0;

  if (plan.summary) {
    aiBox.append(element("p", "itinerary-notice", String(plan.summary)));
  }

  plan.days.forEach((day, index) => {
    const items = Array.isArray(day.items) ? day.items : [];
    const dayTotal = items.reduce(
      (sum, item) => sum + clampRupees(item.estCostInr),
      0
    );

    estimated += dayTotal;

    const details = element("details", "itinerary-day");
    details.open = index === 0;

    const summary = element("summary", "day-summary");
    const heading = element("div", "day-heading");
    const text = element("div");

    text.append(
      element("h4", "", String(day.title || "Day " + (index + 1))),
      element("span", "day-meta", "Estimated " + formatMoney(dayTotal * 100))
    );

    heading.append(
      element("span", "day-number", String(index + 1).padStart(2, "0")),
      text
    );

    summary.append(heading);
    details.append(summary);

    items.forEach((item) => {
      const card = element("div", "activity-card");

      card.append(
        element("span", "activity-time", String(item.time || "")),
        element("h5", "", String(item.title || "")),
        element("p", "", String(item.description || ""))
      );

      const actions = element("div", "activity-actions");
      const cost = clampRupees(item.estCostInr);

      if (cost > 0) {
        actions.append(
          element("span", "helper-text", "About " + formatMoney(cost * 100))
        );
      }

      actions.append(
        mapLink(String(item.title || "") + " " + currentTrip.destination)
      );

      card.append(actions);
      details.append(card);
    });

    aiBox.append(details);
  });

  const over = estimated * 100 > currentTrip.budget;

  aiBox.prepend(
    element(
      "p",
      over ? "itinerary-notice is-warning" : "itinerary-notice",
      "AI estimate for the whole plan: " + formatMoney(estimated * 100) +
        " against your budget of " + formatMoney(currentTrip.budget) +
        (over
          ? ". This plan is over budget: regenerate it or skip some activities."
          : ". It fits your budget.")
    )
  );

  if (Array.isArray(plan.tips) && plan.tips.length) {
    const tips = element("ul", "ai-tips");

    plan.tips.slice(0, 5).forEach((tip) => {
      tips.append(element("li", "", String(tip)));
    });

    aiBox.append(tips);
  }
}

async function loadAiItinerary(tripId) {
  setAiStatus("Loading plan...");

  try {
    const saved = await apiRequest("/api/trips/" + tripId + "/itinerary");

    if (tripId !== currentTripId) return;

    renderAiItinerary(JSON.parse(saved.contentJson));
    setAiStatus("AI plan ready");
  } catch (error) {
    if (tripId !== currentTripId) return;

    renderAiItinerary(null);
    setAiStatus(error.status === 404 ? "Not generated yet" : "Could not load plan");
  }
}

// Called at the end of updateControls(), so it runs on every state change.
function refreshAiControls() {
  aiButton.disabled = aiBusy || apiBusy || currentTripId === null;
  deleteTripButton.disabled = aiBusy || apiBusy || currentTripId === null;

  if (currentTripId !== aiLoadedFor) {
    aiLoadedFor = currentTripId;
    aiBox.replaceChildren();
    aiMessage.textContent = "";

    if (currentTripId === null) {
      aiStatus.textContent = "Save a trip first";
    } else {
      loadAiItinerary(currentTripId);
    }
  }
}

aiButton.addEventListener("click", async () => {
  if (aiBusy || currentTripId === null) return;

  const tripId = currentTripId;

  aiBusy = true;
  refreshAiControls();
  setAiStatus("Planning...", "The AI is writing your plan. This can take up to a minute.");

  try {
    const saved = await apiRequest(
      "/api/trips/" + tripId + "/itinerary/generate",
      { method: "POST", timeoutMs: 120000 }
    );

    if (tripId === currentTripId) {
      renderAiItinerary(JSON.parse(saved.contentJson));
      setAiStatus("AI plan ready");
    }
  } catch (error) {
    if (tripId === currentTripId) setAiStatus("Failed", error.message);
  } finally {
    aiBusy = false;
    refreshAiControls();
  }
});

deleteTripButton.addEventListener("click", async () => {
  if (apiBusy || aiBusy || currentTripId === null) return;

  const confirmed = window.confirm(
    "Delete trip #" + currentTripId + " with all its expenses and its AI plan?"
  );

  if (!confirmed) return;

  setBusy(true);

  try {
    await apiRequest("/api/trips/" + currentTripId, { method: "DELETE" });
    window.location.reload();
  } catch (error) {
    databaseStatus.textContent = error.message;
    setBusy(false);
  }
});

/* Chat */

const chatForm = $("#chat-form");
const chatInput = $("#chat-input");
const chatLog = $("#chat-messages");
const chatHistory = [];
let chatBusy = false;

$("#chat-notice").textContent =
  "Ask about your destination, budget or plans. Open a saved trip and the " +
  "answers use its budget and spending.";

function addChatBubble(role, text) {
  const bubble = element("div", "chat-bubble " + role, text);
  chatLog.append(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
  return bubble;
}

chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const message = chatInput.value.trim();

  if (!message || chatBusy) return;

  chatBusy = true;
  chatInput.value = "";
  addChatBubble("user", message);

  const reply = addChatBubble("assistant", "Thinking...");

  try {
    const result = await apiRequest("/api/chat", {
      ...writeOptions({
        tripId: currentTripId,
        message,
        history: chatHistory.slice(-10)
      }),
      timeoutMs: 60000
    });

    reply.textContent = result.reply;

    chatHistory.push(
      { role: "user", content: message },
      { role: "assistant", content: result.reply }
    );
  } catch (error) {
    reply.textContent = error.message;
    reply.classList.add("is-error");
  } finally {
    chatBusy = false;
    chatLog.scrollTop = chatLog.scrollHeight;
  }
});

/* 11. Initial load */

renderSavedTripOptions();
updateControls();
refreshSavedTrips();