# TripTally

**A budget-first trip planner for Indian travellers.** An AI drafts a day-by-day plan that respects your rupee budget, a Spring Boot backend tracks every expense against it, and a chat assistant answers questions using your trip's real numbers.

![CI](https://github.com/Pratuuu05/TripTally/actions/workflows/ci.yml/badge.svg)

**Live demo:** _add your link here after deploying_

![Trip overview](docs/screenshots/overview.png)

## Features

- **Plans any destination within your budget.** Generates a day-by-day itinerary with estimated costs, and tells you whether the whole plan fits your budget.
- **Tracks spending per category.** Budget is split across transport, stay, food, activities, other and an emergency buffer, with a warning when a category goes over.
- **Trip-aware chat.** Every question is sent together with your trip's budget and spending, so answers use your actual numbers.
- **Saved trips.** Trips, expenses and AI plans are stored in a database; deleting a trip removes everything attached to it.

![AI itinerary](docs/screenshots/ai-plan.png)
![Chat](docs/screenshots/chat.png)

## Architecture

```mermaid
flowchart LR
  UI[Browser UI: vanilla JS] -->|REST and JSON| API[Spring Boot API]
  API -->|JPA| DB[(MySQL or H2)]
  API -->|HTTPS| LLM[LLM API: Claude or Gemini]
```

The frontend is served by the same Spring Boot app, so there is one thing to run and no CORS setup.

## Tech stack

Java, Spring Boot 4, Spring Data JPA, MySQL (H2 for demo mode), JUnit 5, vanilla JavaScript, Docker, GitHub Actions.

## Run it locally

**Demo mode (no database needed).** Starts with an in-memory database and one sample Goa trip.

```bash
cd backend
SPRING_PROFILES_ACTIVE=demo ./mvnw spring-boot:run
```

On Windows PowerShell:

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE="demo"; .\mvnw.cmd spring-boot:run
```

Open http://127.0.0.1:8080.

**Enable the AI features.** Set one of these before starting the app:

| Provider | Variables |
| --- | --- |
| Anthropic Claude (default) | `ANTHROPIC_API_KEY` |
| Google Gemini (free tier available) | `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` |

Without a key the app still works; AI buttons show a clear "not configured" message.

**MySQL mode.** Create an empty database called `triptally`, set `DB_USERNAME` and `DB_PASSWORD`, and start the app without the demo profile.

**Run the tests:** `cd backend && ./mvnw clean test`

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/trips` | List saved trips |
| POST | `/api/trips` | Create a trip |
| GET | `/api/trips/{id}` | Read one trip |
| DELETE | `/api/trips/{id}` | Delete a trip with its expenses and plan |
| GET | `/api/trips/{id}/summary` | Budget split, spending and warnings |
| GET, POST | `/api/trips/{id}/expenses` | List or add expenses |
| DELETE | `/api/trips/{id}/expenses/{expenseId}` | Remove an expense |
| GET | `/api/trips/{id}/itinerary` | Read the saved AI plan |
| POST | `/api/trips/{id}/itinerary/generate` | Generate and save an AI plan |
| POST | `/api/chat` | Trip-aware chat reply |

## Engineering decisions

- **Money is stored as whole paise** (a `long`), never as floating point, so totals stay exact.
- **AI output is validated before it is saved.** The reply must parse as JSON and contain a non-empty `days` list; otherwise the user gets a clear error and nothing bad is stored.
- **No database transaction is held open during the AI call.** The call can take many seconds, so the result is saved afterwards.
- **The AI provider sits behind an interface** (`LlmClient`), so Claude and Gemini are interchangeable.
- **Cost guard.** An hourly cap on AI calls and a 10-day limit on AI itineraries keep a public demo from running up costs.
- **Safe rendering.** Typed text is flattened before it enters a prompt, and AI text is shown with `textContent`, so a reply cannot inject HTML.
- **Failed writes are handled, not retried blindly.** If a save fails in an unknown state, the UI asks the user to refresh and check before trying again, to avoid duplicates.

## Limitations and next steps

- No user accounts yet; planned with Spring Security and JWT, with trips scoped per user.
- The hosted demo uses an in-memory database, so data resets when the server restarts.
- Planned: Flyway migrations, integration tests against real MySQL, streaming chat replies.
