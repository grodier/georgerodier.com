import { DOCUMENT, recordKey, type AtRecord } from "../lib/post.ts";
import { Conflict, storage, type Config, type Store } from "./store.ts";

const KEY = "write:demo";

export function openStore({ did, sample }: Config): Store {
  const read = (): AtRecord[] => JSON.parse(storage.getItem(KEY) ?? "null") ?? sample;
  const without = (key: string, cid: string | null) => {
    const records = read();
    const current = records.find((record) => recordKey(record.uri) === key);
    if ((current?.cid ?? null) !== cid) throw new Conflict();
    return records.filter((record) => record !== current);
  };
  const write = (records: AtRecord[]) => storage.setItem(KEY, JSON.stringify(records));

  return {
    resume: async () => true,
    signIn: async () => {},
    signOut: async () => {},
    list: async () => read(),
    async save(key, value, cid) {
      const record = { uri: `at://${did}/${DOCUMENT}/${key}`, cid: String(Math.random()), value };
      write([record, ...without(key, cid)]);
      return record;
    },
    remove: async (key, cid) => write(without(key, cid)),
  };
}
