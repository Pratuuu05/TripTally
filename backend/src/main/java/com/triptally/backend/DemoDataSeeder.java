package com.triptally.backend;

import java.time.LocalDate;

import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("demo")
public class DemoDataSeeder implements CommandLineRunner {

    private final TripRepository tripRepository;
    private final ExpenseRepository expenseRepository;

    public DemoDataSeeder(TripRepository tripRepository,
                          ExpenseRepository expenseRepository) {
        this.tripRepository = tripRepository;
        this.expenseRepository = expenseRepository;
    }

    @Override
    public void run(String... args) {
        if (tripRepository.count() > 0) {
            return;
        }

        Trip trip = new Trip();
        trip.setOrigin("Pune");
        trip.setDestination("Goa");
        trip.setStartDate(LocalDate.now().plusDays(10));
        trip.setEndDate(LocalDate.now().plusDays(14));
        trip.setTravellers(3);
        trip.setBudgetPaise(4_500_000L); // Rs 45,000
        trip.setTravelStyle("balanced");
        Trip saved = tripRepository.save(trip);

        add(saved, "Pune to Goa train tickets", "transport", 420_000L);
        add(saved, "Beach villa, 4 nights", "stay", 1_650_000L);
        add(saved, "Seafood lunch at Candolim", "food", 280_000L);
        add(saved, "Scooter rental", "activities", 90_000L);
    }

    private void add(Trip trip, String description, String category, long amountPaise) {
        Expense expense = new Expense();
        expense.setTrip(trip);
        expense.setDescription(description);
        expense.setCategory(category);
        expense.setAmountPaise(amountPaise);
        expenseRepository.save(expense);
    }
}
