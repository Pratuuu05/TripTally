package com.triptally.backend;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseRepository extends JpaRepository<Expense, Long> {

    List<Expense> findByTrip_IdOrderByIdAsc(Long tripId);

    Optional<Expense> findByIdAndTrip_Id(Long id, Long tripId);

    void deleteByTrip_Id(Long tripId);
}
