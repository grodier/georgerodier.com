export const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const status = element("status");
const confirmation = element<HTMLDialogElement>("confirm");

export function say(text: string, url?: string) {
  status.textContent = text;
  if (!url) return;
  const link = document.createElement("a");
  link.href = link.textContent = url;
  status.append(" ", link);
}

// fetch() throws a TypeError when no answer arrives, which can happen after the change was saved.
export const reason = (error: unknown) =>
  error instanceof TypeError ? "no answer came back. Check your connection and try again" : (error as Error).message;

export function ask(question: string, action: string) {
  element("question").textContent = question;
  element("yes").textContent = action;
  confirmation.returnValue = "";
  confirmation.showModal();
  return new Promise<boolean>((resolve) => {
    confirmation.onclose = () => resolve(confirmation.returnValue === "yes");
  });
}

export const stopAsking = () => confirmation.close();

element("yes").onclick = () => confirmation.close("yes");
element("no").onclick = stopAsking;

export function tidyUrl(input: HTMLInputElement) {
  const url = input.value.trim();
  input.value = url && !/^[a-z]+:/i.test(url) ? `https://${url}` : url;
}
