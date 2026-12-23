import { DOCUMENT, recordKey, type AtRecord } from "../lib/post.ts";
import sample from "../sample/records.json";
import { Conflict, storage, type Config, type Store } from "./store.ts";

const RECORDS = "write:demo";
const SESSION = "write:demo-session";

export function openStore({ did }: Config): Store {
  const read = (): AtRecord[] => JSON.parse(storage.getItem(RECORDS) ?? "null") ?? sample.records;
  const without = (key: string, cid: string | null) => {
    const records = read();
    const current = records.find((record) => recordKey(record.uri) === key);
    if ((current?.cid ?? null) !== cid) throw new Conflict();
    return records.filter((record) => record !== current);
  };
  const write = (records: AtRecord[]) => storage.setItem(RECORDS, JSON.stringify(records));

  return {
    resume: async () => storage.getItem(SESSION) !== null,
    signIn: async () => storage.setItem(SESSION, ""),
    signOut: async () => storage.removeItem(SESSION),
    list: async () => read(),
    async save(key, value, cid) {
      const record = { uri: `at://${did}/${DOCUMENT}/${key}`, cid: String(Math.random()), value };
      write([record, ...without(key, cid)]);
      return record;
    },
    remove: async (key, cid) => write(without(key, cid)),
  };
}
