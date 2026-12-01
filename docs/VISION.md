# Vision

Adrian's original notes are in `docs/notes/idea-v1.png` and `docs/notes/idea-v2-ai-and-knowledge.png`. This file restates them.

## Core pillars

1. **A large, randomly generated island world.**
2. **Living environment.** Different biomes, weather and environments. Animals and plants run their own ecosystem: food chain, growth, death, seasons.
3. **Humans and society.** Behavior and cooperation, conflict, factions, leaders who rise, jobs and roles, discoveries, and a society that progresses.
4. **Humans change their environment.** Building, destroying and farming feed back into their society. Their decisions are goal-oriented, and **their thinking is visible to the player**.
5. **City building.** Roads, farms, towns.

**Design:** 2D pixel art, web-based.

## Human AI

- **State machine + LLM.** A state machine runs routine behavior every tick. An LLM decides *state changes* at meaningful decision points.
- **Characters are their context:** memories, what they've learned, their experiences.
- **Knowledge is a resource,** as in real life. It can be **shared, taught, remembered, forgotten** (when its holders die), and eventually **documented** through different means: oral tradition → symbols → writing.

## The mic idea (long-term differentiator)

- Hooked up to a mic, **you are a character in the game.**
- People interact with you and you interact with them. You can try to lead, but if they don't like you, they won't follow you.
- Needs many AI characters plus orchestration.

## Comparable games, and how this one is different

- **WorldBox:** closest in look (2D pixel art, islands, civilizations), but its people are shallow.
- **RimWorld:** strong colonist needs and jobs, but no real conversation or knowledge model.
- **Dwarf Fortress:** deep simulation and history, but not approachable.
- **What's different here:** readable *thinking* (intent and memory logs), knowledge as a living system, and the player as an embodied character whom the NPCs judge.

## Design principles

- **Emergent over scripted.** Factions, roads (worn by foot traffic), discoveries (earned by doing things) and history should come out of systems, not menus.
- **Legibility.** The player should always be able to inspect *why* something happened: tile inspector, intent log, memory.
- **LLM at the edges, not in the loop.** Decisions at key moments, for important characters, batched. Never per tick.
