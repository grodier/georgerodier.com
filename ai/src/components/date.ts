import { site } from "../config.ts";

const format = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: site.timeZone,
});

export const formatDate = (iso: string) => format.format(new Date(iso));
