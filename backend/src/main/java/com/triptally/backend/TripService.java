package com.triptally.backend;

import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TripService {

    private final TripRepository tripRepository;
    private final ExpenseRepository expenseRepository;
    private final ItineraryRepository itineraryRepository;

    public TripService(TripRepository tripRepository,
                       ExpenseRepository expenseRepository,
                       ItineraryRepository itineraryRepository) {
        this.tripRepository = tripRepository;
        this.expenseRepository = expenseRepository;
        this.itineraryRepository = itineraryRepository;
    }

    public Trip requireTrip(Long id) {
        return tripRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Trip not found."));
    }

    public static int daysOf(Trip trip) {
        return (int) ChronoUnit.DAYS.between(
                trip.getStartDate(), trip.getEndDate()) + 1;
    }

    public BudgetPlanner.Summary summary(Long tripId) {
        Trip trip = requireTrip(tripId);

        Map<String, Long> spent = expenseRepository
                .findByTrip_IdOrderByIdAsc(tripId).stream()
                .collect(Collectors.groupingBy(Expense::getCategory,
                        Collectors.summingLong(Expense::getAmountPaise)));

        return BudgetPlanner.summarise(trip.getBudgetPaise(), daysOf(trip),
                trip.getTravellers(), spent);
    }

    // One transaction: expenses and trip are removed together or not at all.
    @Transactional
    public void delete(Long id) {
        Trip trip = requireTrip(id);
        expenseRepository.deleteByTrip_Id(id);
        itineraryRepository.deleteByTrip_Id(id);
        tripRepository.delete(trip);
    }
}
