"use strict";

const fs = require("node:fs");
const path = require("node:path");
const LIMIT = 10;
const MAX = 10_000_000;

function playerName(input) {
  if (typeof input !== "string") return "";
  const name = input.normalize("NFC").trim().replace(/\s+/gu, " ");
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _'-]{0,19}$/u.test(name) ? name : "";
}

function parseRun(body) {
  const name = playerName(body?.player);
  if (!name) return null;
  const { meters, mangos, score } = body;
  if (![meters, mangos, score].every(n => Number.isSafeInteger(n) && n >= 0 && n <= MAX)
    || score !== meters + mangos * 10 || mangos > 3 * Math.ceil(meters / 9)) return null;
  return { name, score };
}

const keyFor = name => name.toLowerCase().normalize("NFC");
// Orden total, incluso para empates. El cursor identifica la última fila mostrada.
const rankFor = row => String(MAX - row.score).padStart(8, "0") + ":" + keyFor(row.name);
function cursorKey(cursor) {
  if (typeof cursor !== "string" || !/^\d{8}:/.test(cursor)) return null;
  const name = playerName(cursor.slice(9));
  return name && keyFor(name) === cursor.slice(9) ? name : null;
}
function page(rows) {
  const players = rows.slice(0, LIMIT);
  return { players, next: rows.length > LIMIT ? rankFor(players.at(-1)) : null };
}

// Al ejecutar Node localmente, un proceso conserva las marcas entre reinicios.
function localBoard(file) {
  const rows = new Map(fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8")).map(row => [keyFor(row.name), row]) : []);
  return {
    best(name) { return rows.get(keyFor(name)) || null; },
    list(cursor) {
      return page([...rows.values()].filter(r => rankFor(r) > cursor)
        .sort((a,b) => Buffer.compare(Buffer.from(rankFor(a)), Buffer.from(rankFor(b)))));
    },
    save(row) {
      const key = keyFor(row.name);
      const prev = rows.get(key);
      if (prev && prev.score >= row.score) return { ...prev, improved: false };
      const best = { name: prev?.name ?? row.name, score: row.score };
      const updated = new Map(rows).set(key, best);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + ".tmp", JSON.stringify([...updated.values()]));
      fs.renameSync(file + ".tmp", file);
      rows.set(key, best);
      return { ...best, improved: true };
    }
  };
}

function dynamoBoard(TableName, client) {
  const { DynamoDBClient, GetItemCommand, QueryCommand, UpdateItemCommand } = require("@aws-sdk/client-dynamodb");
  const db = client || new DynamoDBClient({});
  const key = name => ({ playerId: { S: keyFor(name) } });
  const decode = item => item ? { name: item.displayName.S, score: Number(item.points.N) } : null;
  const board = { S: "global" };
  async function best(name) {
    const result = await db.send(new GetItemCommand({ TableName, Key: key(name), ConsistentRead: true }));
    return decode(result.Item);
  }
  return {
    best,
    async list(cursor) {
      const result = await db.send(new QueryCommand({
        TableName, IndexName: "byScore", Limit: LIMIT + 1,
        KeyConditionExpression: "board = :board",
        ExpressionAttributeValues: { ":board": board },
        ExclusiveStartKey: cursor ? { ...key(cursorKey(cursor)), board, rankKey: { S: cursor } } : undefined
      }));
      return page(result.Items.map(decode));
    },
    async save(row) {
      // La condición se evalúa en DynamoDB, también entre Lambdas concurrentes.
      try {
        const result = await db.send(new UpdateItemCommand({
          TableName, Key: key(row.name),
          ConditionExpression: "attribute_not_exists(points) OR points < :points",
          UpdateExpression: "SET displayName = if_not_exists(displayName, :name), points = :points, board = :board, rankKey = :rank",
          ExpressionAttributeValues: {
            ":name": { S: row.name }, ":points": { N: String(row.score) },
            ":board": board, ":rank": { S: rankFor(row) }
          },
          ReturnValues: "ALL_NEW"
        }));
        return { ...decode(result.Attributes), improved: true };
      } catch (error) {
        if (error.name !== "ConditionalCheckFailedException") throw error;
        return { ...await best(row.name), improved: false };
      }
    }
  };
}

module.exports = { playerName, parseRun, cursorKey, localBoard, dynamoBoard };
