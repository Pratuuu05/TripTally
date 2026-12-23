package com.triptally.backend;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/trips/{tripId}/itinerary")
public class ItineraryController {

    private final ItineraryService itineraryService;

    public ItineraryController(ItineraryService itineraryService) {
        this.itineraryService = itineraryService;
    }

    @GetMapping
    public ItineraryResponse get(@PathVariable("tripId") Long tripId) {
        return toResponse(itineraryService.find(tripId));
    }

    @PostMapping("/generate")
    public ItineraryResponse generate(@PathVariable("tripId") Long tripId) {
        return toResponse(itineraryService.generate(tripId));
    }

    private static ItineraryResponse toResponse(Itinerary itinerary) {
        return new ItineraryResponse(itinerary.getId(), itinerary.getContentJson(),
                itinerary.getGeneratedAt().toString());
    }

    public record ItineraryResponse(Long id, String contentJson, String generatedAt) {
    }
}
