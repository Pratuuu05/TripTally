package com.triptally.backend;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.boot.json.JsonParseException;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ItineraryService {

    private static final int MAX_AI_DAYS = 10;

    private static final String SYSTEM = """
            You are the trip planner inside TripTally, an app for travellers from India.
            Reply with ONE JSON object and nothing else: no markdown, no commentary.
            All money is in Indian rupees (INR), as whole numbers.
            Use real, well-known places. Costs are realistic estimates, not quotes.
            The total of all estCostInr values must stay below the budget you are given. Aim for about 85 percent of it.
            """;

    private final LlmClient llm;
    private final AiUsageGuard guard;
    private final TripService tripService;
    private final ItineraryRepository itineraryRepository;

    public ItineraryService(LlmClient llm, AiUsageGuard guard,
                            TripService tripService,
                            ItineraryRepository itineraryRepository) {
        this.llm = llm;
        this.guard = guard;
        this.tripService = tripService;
        this.itineraryRepository = itineraryRepository;
    }

    public Itinerary find(Long tripId) {
        tripService.requireTrip(tripId);
        return itineraryRepository.findByTrip_Id(tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "No itinerary has been generated yet."));
    }

    // Not @Transactional on purpose: no DB transaction is held during the AI call.
    public Itinerary generate(Long tripId) {
        Trip trip = tripService.requireTrip(tripId);
        int days = TripService.daysOf(trip);

        if (days > MAX_AI_DAYS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "AI itineraries support trips of up to " + MAX_AI_DAYS + " days.");
        }

        guard.check();

        String reply = llm.complete(SYSTEM,
                List.of(new LlmClient.Message("user", buildPrompt(trip, days))), 6000);
        String json = validJson(reply);

        Itinerary itinerary = itineraryRepository.findByTrip_Id(tripId)
                .orElseGet(Itinerary::new);
        itinerary.setTrip(trip);
        itinerary.setContentJson(json);
        itinerary.setGeneratedAt(Instant.now());
        return itineraryRepository.save(itinerary);
    }

    // Keeps only the JSON object and rejects anything that is not a plan with days.
    static String validJson(String reply) {
        int start = reply.indexOf('{');
        int end = reply.lastIndexOf('}');

        if (start < 0 || end <= start) {
            throw invalidReply();
        }

        String json = reply.substring(start, end + 1);

        try {
            Map<String, Object> parsed = JsonParserFactory.getJsonParser().parseMap(json);
            if (!(parsed.get("days") instanceof List<?> days) || days.isEmpty()) {
                throw invalidReply();
            }
        } catch (JsonParseException e) {
            throw invalidReply();
        }

        return json;
    }

    // One line, no stray whitespace: stops typed text from reshaping the prompt.
    static String clean(String text) {
        return text == null ? "" : text.strip().replaceAll("\\s+", " ");
    }

    private static ResponseStatusException invalidReply() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "The AI reply was not a valid plan. Please try again.");
    }

    private static String buildPrompt(Trip trip, int days) {
        long budgetInr = trip.getBudgetPaise() / 100;

        return """
                Plan a %d-day trip.
                From: %s
                To: %s
                Dates: %s to %s
                Travellers: %d
                Total budget for the whole trip and all travellers: INR %d
                Rough daily budget: INR %d
                Travel style: %s

                Return JSON in exactly this shape:
                {"summary": "one sentence", "days": [{"day": 1, "title": "short theme", "items": [{"time": "Morning", "title": "place or activity", "description": "one or two sentences", "estCostInr": 0, "category": "transport"}]}], "tips": ["short practical tip"]}

                Rules:
                - exactly %d entries in "days", numbered from 1
                - 3 or 4 items per day; "time" is Morning, Afternoon or Evening (day 1 may start with Arrival, the last day may end with Departure)
                - "category" is one of transport, stay, food, activities, other
                - "estCostInr" is the cost for all travellers together, as a whole number
                - include stay, food and local transport so the total is realistic
                - add up every estCostInr before you answer; if the sum is above the budget, make the plan cheaper
                - at most 3 short tips
                """.formatted(days, clean(trip.getOrigin()), clean(trip.getDestination()),
                trip.getStartDate(), trip.getEndDate(), trip.getTravellers(),
                budgetInr, budgetInr / days, clean(trip.getTravelStyle()), days);
    }
}
