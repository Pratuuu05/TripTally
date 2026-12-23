package com.triptally.backend;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/trips/{tripId}/expenses")
public class ExpenseController {

    private static final Set<String> CATEGORIES =
            Set.of("transport", "stay", "food", "activities", "other");

    private final ExpenseRepository expenseRepository;
    private final TripRepository tripRepository;

    public ExpenseController(ExpenseRepository expenseRepository,
                             TripRepository tripRepository) {
        this.expenseRepository = expenseRepository;
        this.tripRepository = tripRepository;
    }

    @GetMapping
    public List<ExpenseResponse> getExpenses(
            @PathVariable("tripId") Long tripId) {

        requireTrip(tripId);

        return expenseRepository.findByTrip_IdOrderByIdAsc(tripId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @PostMapping
    public ResponseEntity<ExpenseResponse> addExpense(
            @PathVariable("tripId") Long tripId,
            @RequestBody ExpenseRequest request) {

        Trip trip = requireTrip(tripId);

        if (request == null) {
            throw badRequest("Expense details are required.");
        }

        String description = request.description() == null
                ? "" : request.description().strip();

        if (description.isBlank() || description.length() > 100) {
            throw badRequest("Description must contain 1 to 100 characters.");
        }

        String category = request.category() == null
                ? "" : request.category().strip().toLowerCase(Locale.ROOT);

        if (!CATEGORIES.contains(category)) {
            throw badRequest("Choose a valid expense category.");
        }

        long amountPaise = validateAmount(request.amountPaise());

        Expense expense = new Expense();
        expense.setTrip(trip);
        expense.setDescription(description);
        expense.setCategory(category);
        expense.setAmountPaise(amountPaise);

        Expense saved = expenseRepository.save(expense);

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(toResponse(saved));
    }

    @DeleteMapping("/{expenseId}")
    public ResponseEntity<Void> deleteExpense(
            @PathVariable("tripId") Long tripId,
            @PathVariable("expenseId") Long expenseId) {

        Expense expense = expenseRepository
                .findByIdAndTrip_Id(expenseId, tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Expense not found for this trip."));

        expenseRepository.delete(expense);

        return ResponseEntity.noContent().build();
    }

    private Trip requireTrip(Long tripId) {
        return tripRepository.findById(tripId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Trip not found."));
    }

    private long validateAmount(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0
                || amount.compareTo(BigDecimal.valueOf(1_000_000_000L)) > 0) {
            throw badRequest("Amount must be between 1 and 1000000000 paise.");
        }

        try {
            return amount.longValueExact();
        } catch (ArithmeticException exception) {
            throw badRequest("Amount in paise must be a whole number.");
        }
    }

    private ExpenseResponse toResponse(Expense expense) {
        return new ExpenseResponse(
                expense.getId(),
                expense.getDescription(),
                expense.getCategory(),
                expense.getAmountPaise());
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    public record ExpenseRequest(
            String description, String category, BigDecimal amountPaise) {
    }

    public record ExpenseResponse(
            Long id, String description, String category, Long amountPaise) {
    }
}