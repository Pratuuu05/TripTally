package com.triptally.backend;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/trips/{tripId}/summary")
public class SummaryController {

    private final TripService tripService;

    public SummaryController(TripService tripService) {
        this.tripService = tripService;
    }

    @GetMapping
    public BudgetPlanner.Summary getSummary(@PathVariable("tripId") Long tripId) {
        return tripService.summary(tripId);
    }
}
