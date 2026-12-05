# CLAUDE.md

Zasady pracy dla agentów AI w tym repozytorium. Zespół liczy 4 osoby, więc trzymaj się ich ściśle.

## Zakres

- Trzymaj się założeń z `PLAN.md`. To on określa, co budujemy.
- Nie dopisuj nowych celów ani nie wymyślaj dodatkowej funkcjonalności.
- Nie zmieniaj `PLAN.md` bez wyraźnej prośby człowieka.

## Decyzje i brak informacji

- Gdy trzeba podjąć decyzję, a brakuje informacji, zapytaj człowieka.
- Nie szukaj obejść ani rozwiązań naokoło. Jeśli coś nie działa albo jest zablokowane, zatrzymaj się i zgłoś to.

## Git

- Każda osoba ma swój branch. Pracuj tylko na branchu osoby, z którą pracujesz.
- Agenci mogą pushować, ale tylko na swój branch roboczy. Nigdy nie pushuj na `main` ani `master`.
- Merge robimy ręcznie. Agent nie robi merge'y, rebase'ów cudzych branchy ani nie otwiera i nie scala PR-ów bez prośby.
- Bez force-pusha.

## Commity

- Krótkie i rzeczowe: jedna linia, opis tego, co zostało zmienione.
- Jeden commit to jedna logiczna zmiana.
- AI nie dodaje się jako współautor ani kontrybutor: żadnych linii `Co-Authored-By`, podpisów „Generated with…” ani innych dopisków o AI w commitach i PR-ach.
