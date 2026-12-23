package com.triptally.backend;

import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ChatService {

    private static final String BASE = """
            You are TripTally's assistant for travellers from India. Answer in under 150 words.
            Use rupees. Prices are rough estimates, never quotes, and you cannot book anything.
            If a question is unrelated to travel or trip budgets, politely steer back to the trip.
            """;

    private final LlmClient llm;
    private final AiUsageGuard guard;
    private final TripService tripService;

    public ChatService(LlmClient llm, AiUsageGuard guard, TripService tripService) {
        this.llm = llm;
        this.guard = guard;
        this.tripService = tripService;
    }

    public String reply(Long tripId, String message, List<LlmClient.Message> history) {
        String text = message == null ? "" : message.strip();

        if (text.isEmpty() || text.length() > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Message must contain 1 to 1000 characters.");
        }

        // Build the context first, so a 404 for a missing trip uses no AI quota.
        String system = tripId == null ? BASE : BASE + tripContext(tripId);
        guard.check();

        List<LlmClient.Message> messages = new ArrayList<>();

        if (history != null) {
            int from = Math.max(0, history.size() - 10);

            for (LlmClient.Message turn : history.subList(from, history.size())) {
                boolean validRole = turn != null
                        && ("user".equals(turn.role()) || "assistant".equals(turn.role()));

                if (validRole && turn.content() != null && !turn.content().isBlank()) {
                    messages.add(new LlmClient.Message(turn.role(), truncate(turn.content(), 2000)));
                }
            }
        }

        // The API requires the conversation to start with a user turn.
        while (!messages.isEmpty() && "assistant".equals(messages.get(0).role())) {
            messages.remove(0);
        }

        messages.add(new LlmClient.Message("user", text));
        return llm.complete(system, messages, 700);
    }

    private String tripContext(Long tripId) {
        Trip trip = tripService.requireTrip(tripId);
        BudgetPlanner.Summary summary = tripService.summary(tripId);

        StringBuilder out = new StringBuilder(String.format("%n%nThe user's current trip:%n"));
        out.append(String.format("- Route: %s to %s%n",
                ItineraryService.clean(trip.getOrigin()), ItineraryService.clean(trip.getDestination())));
        out.append(String.format("- Dates: %s to %s (%d days), %d traveller(s), style: %s%n",
                trip.getStartDate(), trip.getEndDate(), TripService.daysOf(trip),
                trip.getTravellers(), ItineraryService.clean(trip.getTravelStyle())));
        out.append(String.format("- Total budget: %s, spent: %s, remaining: %s%n",
                rupees(summary.budgetPaise()), rupees(summary.spentPaise()),
                rupees(summary.remainingPaise())));

        for (BudgetPlanner.CategoryLine line : summary.lines()) {
            out.append(String.format("- %s: spent %s of %s suggested%n",
                    line.label(), rupees(line.spentPaise()), rupees(line.allocatedPaise())));
        }

        return out.toString();
    }

    private static String rupees(long paise) {
        return "INR " + paise / 100;
    }

    private static String truncate(String text, int max) {
        return text.length() <= max ? text : text.substring(0, max);
    }
}
