export type Item = { id: number; name: string };

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function fetchItems(): Promise<Item[]> {
  const res = await fetch(`${API}/items`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch items");
  return res.json();
}

export async function postItem(name: string): Promise<Item> {
  const res = await fetch(`${API}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Failed to create item");
  return res.json();
}
