package com.triptally.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ItineraryServiceTest {

    private static final String PLAN = """
            {"summary": "ok", "days": [{"day": 1, "title": "Arrive", "items": []}]}""";

    private static final String NO_DAYS = """
            {"summary": "ok"}""";

    @Test
    void keepsTheJsonAndDropsSurroundingText() {
        String reply = "Here is your plan: " + PLAN + " Enjoy!";
        assertEquals(PLAN, ItineraryService.validJson(reply));
    }

    @Test
    void rejectsAReplyWithNoJson() {
        assertThrows(ResponseStatusException.class,
                () -> ItineraryService.validJson("Sorry, I cannot help with that."));
    }

    @Test
    void rejectsJsonWithoutDays() {
        assertThrows(ResponseStatusException.class,
                () -> ItineraryService.validJson(NO_DAYS));
    }
}
