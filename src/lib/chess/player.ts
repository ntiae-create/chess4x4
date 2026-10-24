const ID_KEY = "mesa44-player";
const NAME_KEY = "mesa44-name";
export const LOCAL_SAVE_KEY = "mesa44-local";

export function getPlayerId(): string {
  const existing = localStorage.getItem(ID_KEY);
  if (existing && /^[A-Za-z0-9_-]{8,40}$/.test(existing)) return existing;
  const id = `p${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  localStorage.setItem(ID_KEY, id);
  return id;
}

export function getSavedName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveName(name: string) {
  localStorage.setItem(NAME_KEY, name.slice(0, 16));
}
