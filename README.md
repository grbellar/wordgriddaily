# boggler

To install dependencies:

```bash
bun install
```

To run:

```bash
bun run index.ts
```

To generate daily boards (requires a word list at `data/wordlist.txt`):

```bash
bun run scripts/generate-boards.ts --count 365 --min 20 --max 50
```

This project was created using `bun init` in bun v1.3.4. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
