import index from "./index.html";

const apiKey = Bun.env.MW_API_KEY;
const boardsPath = "./data/boards.json";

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

type BoardsData = {
  meta?: {
    generatedAt?: string;
    minWords?: number;
    maxWords?: number;
    wordLengths?: [number, number];
  };
  boards?: Board[];
};

const loadBoards = async () => {
  try {
    const data = (await Bun.file(boardsPath).json()) as BoardsData;
    return data.boards ?? [];
  } catch (error) {
    console.warn("Boards file missing or invalid:", error);
    return [];
  }
};

const boards = await loadBoards();

const pad2 = (value: number) => String(value).padStart(2, "0");

const getDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
};

const hashString = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
};

const getDailyBoard = () => {
  if (!boards.length) return null;
  const dateKey = getDateKey();
  const index = hashString(dateKey) % boards.length;
  return { dateKey, board: boards[index] };
};

Bun.serve({
  port: 3001,
  routes: {
    "/": index,
    "/api/board": {
      GET: () => {
        const daily = getDailyBoard();
        if (!daily) {
          return Response.json(
            { error: "Boards not available", letters: [] },
            { status: 503 },
          );
        }
        return Response.json({
          date: daily.dateKey,
          id: daily.board.id,
          letters: daily.board.letters,
          counts: daily.board.counts,
        });
      },
    },
    "/api/validate": {
      GET: async (req) => {
        const url = new URL(req.url);
        const rawWord = url.searchParams.get("word") ?? "";
        const word = rawWord.trim();

        if (!word) {
          return Response.json({ word: "", valid: false, suggestions: [] }, { status: 400 });
        }

        if (!apiKey) {
          return Response.json(
            { word, valid: false, error: "Missing MW_API_KEY" },
            { status: 500 },
          );
        }

        const endpoint = `https://www.dictionaryapi.com/api/v3/references/collegiate/json/${encodeURIComponent(
          word,
        )}?key=${apiKey}`;

        const res = await fetch(endpoint);
        if (!res.ok) {
          return Response.json(
            { word, valid: false, error: "Dictionary API error" },
            { status: 502 },
          );
        }

        const data = await res.json();
        let valid = false;
        let suggestions = [];

        if (Array.isArray(data) && data.length > 0) {
          if (typeof data[0] === "string") {
            suggestions = data;
          } else if (typeof data[0] === "object" && data[0]?.meta) {
            valid = true;
          }
        }

        return Response.json({ word, valid, suggestions });
      },
    },
  },
});
