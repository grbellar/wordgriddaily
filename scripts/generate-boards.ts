type Options = {
  wordlistPath: string;
  outputPath: string;
  targetCount: number;
  minWords: number;
  maxWords: number;
  maxAttempts: number;
  seed: number | null;
};

type Board = {
  id: string;
  letters: string[];
  counts: {
    total: number;
    len3: number;
    len4: number;
    len5: number;
    len6: number;
    len7: number;
    len8: number;
  };
  words: string[];
};

type TrieNode = {
  children: Record<string, TrieNode>;
  isWord: boolean;
};

const defaults: Options = {
  wordlistPath: "./data/wordlist.txt",
  outputPath: "./data/boards.json",
  targetCount: 365,
  minWords: 20,
  maxWords: 50,
  maxAttempts: 50000,
  seed: null,
};

const parseArgs = (argv: string[]) => {
  const options = { ...defaults };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--wordlist" && next) {
      options.wordlistPath = next;
      i += 1;
    } else if (arg === "--output" && next) {
      options.outputPath = next;
      i += 1;
    } else if (arg === "--count" && next) {
      options.targetCount = Number(next);
      i += 1;
    } else if (arg === "--min" && next) {
      options.minWords = Number(next);
      i += 1;
    } else if (arg === "--max" && next) {
      options.maxWords = Number(next);
      i += 1;
    } else if (arg === "--attempts" && next) {
      options.maxAttempts = Number(next);
      i += 1;
    } else if (arg === "--seed" && next) {
      options.seed = Number(next);
      i += 1;
    }
  }
  return options;
};

const createRng = (seed: number | null) => {
  let state = (seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const buildTrie = (words: string[]) => {
  const root: TrieNode = { children: {}, isWord: false };
  for (const word of words) {
    let node = root;
    for (const char of word) {
      node.children[char] ??= { children: {}, isWord: false };
      node = node.children[char];
    }
    node.isWord = true;
  }
  return root;
};

const buildNeighbors = (size: number) => {
  const neighbors: number[][] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const index = row * size + col;
      const list: number[] = [];
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const nr = row + dr;
          const nc = col + dc;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
          list.push(nr * size + nc);
        }
      }
      neighbors[index] = list;
    }
  }
  return neighbors;
};

const letterBag =
  "eeeeeeeeeeeeaaaaaaaaaiiiiiiiionnnnnnrrrrrrttttttllllssssuuuudd" +
  "ddgggbbccmmppffhhvvwwyykjxqz";

const makeBoardLetters = (rng: () => number, total: number) => {
  const letters: string[] = [];
  for (let i = 0; i < total; i += 1) {
    letters.push(letterBag[Math.floor(rng() * letterBag.length)]);
  }
  return letters;
};

const solveBoard = (
  letters: string[],
  neighbors: number[][],
  trie: TrieNode,
) => {
  const found = new Set<string>();
  const visited = Array(letters.length).fill(false);

  const walk = (index: number, node: TrieNode, word: string) => {
    const letter = letters[index];
    const next = node.children[letter];
    if (!next) return;

    const nextWord = word + letter;
    if (next.isWord) {
      found.add(nextWord);
    }
    if (nextWord.length === 8) return;

    visited[index] = true;
    for (const neighbor of neighbors[index]) {
      if (!visited[neighbor]) {
        walk(neighbor, next, nextWord);
      }
    }
    visited[index] = false;
  };

  for (let i = 0; i < letters.length; i += 1) {
    walk(i, trie, "");
  }

  return Array.from(found).sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    return a.localeCompare(b);
  });
};

const buildCounts = (words: string[]) => {
  const counts = {
    total: words.length,
    len3: 0,
    len4: 0,
    len5: 0,
    len6: 0,
    len7: 0,
    len8: 0,
  };
  for (const word of words) {
    const key = `len${word.length}` as keyof typeof counts;
    if (key in counts) {
      counts[key] += 1;
    }
  }
  return counts;
};

const formatId = (index: number) => `board-${String(index).padStart(4, "0")}`;

const main = async () => {
  const options = parseArgs(Bun.argv);
  if (options.minWords > options.maxWords) {
    console.error("Min words must be <= max words.");
    process.exit(1);
  }

  const wordlistFile = Bun.file(options.wordlistPath);
  if (!(await wordlistFile.exists())) {
    console.error(`Missing word list at ${options.wordlistPath}`);
    process.exit(1);
  }

  const wordText = await wordlistFile.text();
  const words = Array.from(
    new Set(
      wordText
        .split(/\r?\n/)
        .map((line) => line.trim().toLowerCase())
        .filter((word) => word.length >= 3 && word.length <= 8 && /^[a-z]+$/.test(word)),
    ),
  );

  console.log(`Loaded ${words.length} words (3-8 letters).`);

  const trie = buildTrie(words);
  const neighbors = buildNeighbors(4);
  const rng = createRng(options.seed);

  const boards: Board[] = [];
  let attempts = 0;

  while (boards.length < options.targetCount && attempts < options.maxAttempts) {
    attempts += 1;
    const letters = makeBoardLetters(rng, 16);
    const boardWords = solveBoard(letters, neighbors, trie);

    if (boardWords.length < options.minWords || boardWords.length > options.maxWords) {
      continue;
    }

    const board: Board = {
      id: formatId(boards.length + 1),
      letters,
      counts: buildCounts(boardWords),
      words: boardWords,
    };

    boards.push(board);
    if (boards.length % 25 === 0) {
      console.log(`Generated ${boards.length} boards after ${attempts} attempts.`);
    }
  }

  if (boards.length < options.targetCount) {
    console.warn(
      `Only generated ${boards.length} boards after ${attempts} attempts (target ${options.targetCount}).`,
    );
  }

  const payload = {
    meta: {
      generatedAt: new Date().toISOString(),
      minWords: options.minWords,
      maxWords: options.maxWords,
      wordLengths: [3, 8],
      count: boards.length,
      attempts,
    },
    boards,
  };

  await Bun.write(options.outputPath, JSON.stringify(payload, null, 2));
  console.log(`Wrote boards to ${options.outputPath}`);
};

await main();
