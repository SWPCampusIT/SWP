import { cookies } from "next/headers"

export async function getSessionCookieHeader() {
  const store = await cookies()
  const items = store.getAll()
  if (items.length === 0) {
    return undefined
  }
  return items.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ")
}
