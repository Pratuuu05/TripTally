package com.triptally.backend;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/trips")
public class TripController {

    private final TripRepository tripRepository;
    private final TripService tripService;

    public TripController(TripRepository tripRepository, TripService tripService) {
        this.tripRepository = tripRepository;
        this.tripService = tripService;
    }

    // GET: read saved trips
    @GetMapping
    public List<Trip> getTrips() {
        return tripRepository.findAll();
    }

    // GET: read one trip
    @GetMapping("/{id}")
    public Trip getTrip(@PathVariable Long id) {
        return tripRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Trip not found"
                ));
    }

    // DELETE: remove a trip together with its expenses
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteTrip(@PathVariable("id") Long id) {
        tripService.delete(id);
        return ResponseEntity.noContent().build();
    }

    // POST: validate and save a new trip
    @PostMapping
    public ResponseEntity<Trip> createTrip(
            @RequestBody TripRequest request) {

        if (request.origin() == null
                || request.origin().isBlank()
                || request.origin().length() > 100
                || request.destination() == null
                || request.destination().isBlank()
                || request.destination().length() > 100) {
            throw badRequest("Enter valid origin and destination.");
        }

        if (request.startDate() == null
                || request.endDate() == null) {
            throw badRequest("Both travel dates are required.");
        }

        long days = ChronoUnit.DAYS.between(
                request.startDate(), request.endDate()
        ) + 1;

        if (request.startDate().isBefore(LocalDate.now())
                || days < 1 || days > 30) {
            throw badRequest(
                    "Choose a trip of 1 to 30 days starting today or later."
            );
        }

        if (request.travellers() == null
                || request.travellers() < 1
                || request.travellers() > 20) {
            throw badRequest("Travellers must be between 1 and 20.");
        }

        if (request.budgetPaise() == null
                || request.budgetPaise() < 100
                || request.budgetPaise() > 1_000_000_000L) {
            throw badRequest("Budget must be between ₹1 and ₹1 crore.");
        }

        Set<String> allowedStyles = Set.of(
                "balanced", "relaxed", "adventure", "culture"
        );

        if (request.travelStyle() == null
                || !allowedStyles.contains(request.travelStyle())) {
            throw badRequest("Choose a valid travel style.");
        }

        Trip trip = new Trip();
        trip.setOrigin(request.origin().trim());
        trip.setDestination(request.destination().trim());
        trip.setStartDate(request.startDate());
        trip.setEndDate(request.endDate());
        trip.setTravellers(request.travellers());
        trip.setBudgetPaise(request.budgetPaise());
        trip.setTravelStyle(request.travelStyle());

        Trip savedTrip = tripRepository.save(trip);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(savedTrip);
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(
                HttpStatus.BAD_REQUEST, message
        );
    }

    // Fields accepted from the client; the database generates the ID.
    public record TripRequest(
            String origin,
            String destination,
            LocalDate startDate,
            LocalDate endDate,
            Integer travellers,
            Long budgetPaise,
            String travelStyle
    ) {
    }
}