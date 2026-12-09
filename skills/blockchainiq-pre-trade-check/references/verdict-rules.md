# Verdict rules (deterministic)

Score starts at 0. Add:

- +1 per risk flag in the brief (max +3)
- +1 if the brief has no coin data (momentum unchecked)
- Per coin: +2 if |24h move| >= 5%, else +1 if >= 3%
- Per event within ~48h: +3 if importance >= 4, else +1 if importance >= 3

Verdict: score >= 4 -> WAIT; 1-3 -> CAUTION; 0 -> GO.
Always list the reasons that produced the score. Missing data downgrades
toward CAUTION; it never upgrades toward GO.
