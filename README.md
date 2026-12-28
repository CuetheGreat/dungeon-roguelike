# Dungeon Roguelike

A turn-based dungeon crawl in the browser: twenty floors down, one life, and a map you can see from the start. Built with React and TypeScript.

[Play it on GitHub Pages](https://cuethegreat.github.io/dungeon-roguelike/)

## What's in it

- **Four classes**: Fighter, Warlock, Blood Assassin and Zephyr, each with its own abilities and resource
- **A full map** of branching rooms: fights, elites, treasure, campfires, merchants, encounters and puzzles
- **A 3D way in**: iron gates that unbar and swing open when you start
- **3D rooms**, one set for each kind of room and each depth, drawn like an ink engraving. Chests open, traps spring and gates lift as you play. Settings has a plain version for slower machines
- **Enemies that show their next move**, with the damage it will do
- **Gear, potions and relics**, with a choice of three relics every third level and after every elite
- **A sorted pack** that groups and stacks what you carry and shows what each piece of gear would change
- **Three difficulties**, seeds you can share, and a daily dungeon that is the same for everyone
- **Saves** after every room, plus run history and 14 achievements, all kept in your browser
- **Keyboard, mouse and touch** controls, and offline play from your second visit

Monsters and their art come from the [D&D 5e API](https://www.dnd5eapi.co/). If it can't be reached, a bundled set is used instead.

## Run it locally

Needs Node.js 22.12 or newer.

```bash
git clone https://github.com/CuetheGreat/dungeon-roguelike.git
cd dungeon-roguelike
npm install
npm run dev
```

Then open `http://localhost:3000`.

| Command | What it does |
|---------|--------------|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-check, then build to `dist/` |
| `npm run preview` | Serve the build |
| `npm test` | Run the tests |
| `npm run typecheck` | Type-check only |

Pushing to `main` tests, builds and deploys to GitHub Pages.

## How the code is laid out

```
src/
├── game/          # Rules. gameStore.ts owns the run and is the only thing the UI talks to
├── entities/      # Classes, enemies, items, relics
├── dungeon/       # Rooms, chests, traps
├── integration/   # Dungeon generator
├── events/        # Encounters
├── puzzles/
├── ui/            # React components, map, sound. room3d.ts draws the rooms with three.js
├── assets/rooms/  # Stone and wood textures
├── App.tsx
└── styles.css
tests/
```

### Balance

`tests/game/bot.ts` plays whole runs through the real store. To see its win rates:

```bash
SIM=100 DIFFICULTY=normal npx vitest run simulation --reporter=verbose --silent=false
```

It should win about 80-95% on Story, 35-60% on Normal and 15-40% on Nightmare. The knobs are `DIFFICULTIES` and `FLOOR_CR` in `src/game/constants.ts` and `DEPTH_GROWTH` in `src/dungeon/room.ts`.

## Contributing

Pull requests are welcome! For major changes, please open an issue first to discuss what you would like to change.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

Please make sure to update tests as appropriate.

## Acknowledgments

- Room textures from [Poly Haven](https://polyhaven.com/), CC0
- 3D rendering by [three.js](https://threejs.org/)
- Monster data provided currently by the [D&D 5e API](https://www.dnd5eapi.co/)
- Inspired by classic roguelikes and dungeon crawlers.