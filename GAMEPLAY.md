# Gameplay

The player controls three detectives pursuing the Professor across Finland. Each detective has a separate travel budget and position. The challenge is to follow leads while keeping enough money and time to intercept the Professor.

## Playing a round

1. **Start a case.** The game selects one of 12 scenarios. Choose one of three difficulty levels and watch the opening news report.
2. **Select a detective.** Click a detective on the map or in the sidebar to open the town view. The first town view opens automatically at the start of a round.
3. **Interview witnesses.** Click people in town to ask whether they saw the Professor, how he travelled and where he went. Available replies can depend on the age of a clue and the detective’s remaining funds. Some characters and objects provide additional visual or audio clues.
4. **Arrange travel.** Buy tickets through conversations. When a detective arrives, a voice line signals that they are ready. Open the town view to continue investigating.
5. **Track the Professor.** He moves between towns, avoids detectives and may commit further crimes. Police faxes and a radar feature that becomes available later help narrow the search.

Catching the Professor wins the round. The score depends on elapsed time, the number of crimes and the difficulty level. The pursuit ends in defeat when time expires or all three detectives run out of travel options. A free ride can keep the pursuit going even when a detective has spent their entire budget.

For debugging, the **Debug** menu can keep the Professor visible on the map throughout the pursuit.

## How arrival and town dialogue work

Player recollections suggested that a detective speaks on arrival and waits for the player to open the town view. The recovered Lingo scripts distinguish two events. The map handler plays a short arrival line, and the town handler selects a separate introduction when the player opens the scene.

| Event | Recording pattern | Selection |
| --- | --- | --- |
| Arrival | `a{detective}_ready{1..3}` | One of three lines for the detective |
| First town view of a round | `a{detective}gi{crime}` | Opening case |
| Later town visits | `a{detective}ti{town}` | Current town |

The scripts also confirm that the player can click townspeople to start conversations. Exact sprite placement, the interpretation of some clue objects and individual dialogue conditions still need verification.

## Recovered scripts

[Extract the scripts from your own ISO](README.md#inspect-the-original-game-logic) to inspect these files under `lingo/MAIN/MAIN/`.

| Script | Behaviour |
| --- | --- |
| `9_h_map.ls` | Travel, arrival audio and the Professor’s movement |
| `10_h_interactivity.ls` | Town scenes and opening dialogue |
| `11_h_dialogs.ls` | Clues, reply conditions and ticket purchases |
| `12_h_events.ls` | Faxes, radar, crimes and the time limit |

[Project overview](README.md) · [Reverse engineering](REVERSE_ENGINEERING.md)
