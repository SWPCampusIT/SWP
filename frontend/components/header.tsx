"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Menu } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { useToast } from "@/components/ui/use-toast"

type InviteSummary = {
  invite_id: number
  invite_code: string
  room_code: string
  room_name: string | null
  building_code: string
  floor: number
  start_time: string
  end_time: string
  purpose: string
  description: string | null
  status: string
  recurrence_id?: string | null
  recurrence_end?: string | null
  recurring_note?: string | null
}

export default function Header() {
  const [isOpen, setIsOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)
  const [authLoaded, setAuthLoaded] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [messageOpen, setMessageOpen] = useState(false)
  const [pendingInvites, setPendingInvites] = useState<InviteSummary[]>([])
  const [invitesLoading, setInvitesLoading] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteActionCode, setInviteActionCode] = useState<string | null>(null)
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()

  const loadPendingInvites = useCallback(
    async (showLoading: boolean) => {
      if (!isAuthenticated) return
      if (showLoading) setInvitesLoading(true)
      try {
        const res = await fetch("/api/bookings/invites", { cache: "no-store" })
        const body = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(body?.detail || "Einladungen konnten nicht geladen werden.")
        }
        const invites = ((body?.invites ?? []) as InviteSummary[]).filter((invite) => invite.status === "pending")
        setPendingInvites(invites)
        setInviteError(null)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Einladungen konnten nicht geladen werden."
        setPendingInvites([])
        setInviteError(message)
      } finally {
        if (showLoading) setInvitesLoading(false)
      }
    },
    [isAuthenticated],
  )

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 10) {
        setScrolled(true)
      } else {
        setScrolled(false)
      }
    }

    window.addEventListener("scroll", handleScroll)
    return () => {
      window.removeEventListener("scroll", handleScroll)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const checkAuth = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" })
        if (!cancelled) {
          setIsAuthenticated(res.ok)
        }
      } catch (error) {
        if (!cancelled) {
          setIsAuthenticated(false)
        }
      } finally {
        if (!cancelled) {
          setAuthLoaded(true)
        }
      }
    }

    checkAuth()

    return () => {
      cancelled = true
    }
  }, [pathname])

  useEffect(() => {
    if (!isAuthenticated) {
      setPendingInvites([])
      setInviteError(null)
      return
    }
    loadPendingInvites(false)
  }, [isAuthenticated, pathname, loadPendingInvites])

  useEffect(() => {
    if (!messageOpen || !isAuthenticated) return
    loadPendingInvites(true)
  }, [messageOpen, isAuthenticated, loadPendingInvites])

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      })
      if (res.ok) {
        setIsAuthenticated(false)
        setIsOpen(false)
        router.push("/")
      }
    } catch (error) {
      console.error("Logout fehlgeschlagen", error)
    } finally {
      setIsLoggingOut(false)
    }
  }

  const handleInviteDecision = async (inviteCode: string, action: "accept" | "decline") => {
    setInviteActionCode(inviteCode)
    try {
      const response = await fetch(`/api/bookings/invites/${encodeURIComponent(inviteCode)}/${action}`, {
        method: "POST",
        cache: "no-store",
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(body?.detail || "Aktion konnte nicht ausgeführt werden.")
      }
      setPendingInvites((prev) => prev.filter((invite) => invite.invite_code !== inviteCode))
      toast({
        title: action === "accept" ? "Einladung angenommen" : "Einladung abgelehnt",
        description:
          action === "accept"
            ? "Der Raum erscheint jetzt in deinen Buchungen."
            : "Die Einladung wurde erfolgreich abgelehnt.",
      })
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("booking:data-changed"))
      }
      setInviteError(null)
    } catch (error) {
      const message = error instanceof Error ? error.message : "Die Einladung konnte nicht aktualisiert werden."
      setInviteError(message)
      toast({
        title: "Aktion fehlgeschlagen",
        description: message,
        variant: "destructive",
      })
    } finally {
      setInviteActionCode(null)
    }
  }

  const formatInviteRange = (startIso: string, endIso: string) => {
    const start = new Date(startIso)
    const end = new Date(endIso)
    const dateFormatter = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" })
    const timeFormatter = new Intl.DateTimeFormat("de-DE", { timeStyle: "short" })
    return `${dateFormatter.format(start)}, ${timeFormatter.format(start)} - ${timeFormatter.format(end)}`
  }

  const navigation = [
    { name: "Startseite", href: "/" },
    { name: "Räume finden", href: "/rooms" },
    { name: "Meine Buchungen", href: "/bookings" },
    { name: "Lerngruppen", href: "/study-groups" },
  ]

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300",
        scrolled ? "bg-white/95 backdrop-blur-md shadow-md" : "bg-transparent",
      )}
    >
      <div className="container flex h-20 items-center justify-between">
        <div className="flex items-center gap-2">
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden">
                <Menu className="h-6 w-6" />
                <span className="sr-only">Toggle menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="border-r-0">
              <div className="flex flex-col gap-6 mt-8">
                <Link href="/" className="flex items-center gap-2 mb-6">
                  <Image src="/logo.png" alt="CampusSpace Logo" width={150} height={50} className="h-10 w-auto" />
                </Link>
                {navigation.map((item) => (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      "text-lg font-medium transition-colors hover:text-blue-600",
                      pathname === item.href ? "text-blue-600 font-semibold" : "text-gray-700",
                    )}
                    onClick={() => setIsOpen(false)}
                  >
                    {item.name}
                  </Link>
                ))}
                <div className="flex flex-col gap-3 mt-6">
                  {!authLoaded ? (
                    <div className="h-10 rounded-md bg-gray-200 animate-pulse" />
                  ) : isAuthenticated ? (
                    <>
                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          setMessageOpen(true)
                          setIsOpen(false)
                        }}
                      >
                        Nachrichten
                      </Button>
                      <Button
                        className="w-full bg-blue-600 hover:bg-blue-700"
                        onClick={handleLogout}
                        disabled={isLoggingOut}
                      >
                        {isLoggingOut ? "Abmelden..." : "Abmelden"}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button asChild className="w-full bg-blue-600 hover:bg-blue-700">
                        <Link href="/login">Anmelden</Link>
                      </Button>
                      <Button asChild variant="outline" className="w-full">
                        <Link href="/register">Registrieren</Link>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </SheetContent>
          </Sheet>
          <Link href="/" className="flex items-center gap-2">
            <Image src="/logo.png" alt="CampusSpace Logo" width={150} height={50} className="h-10 w-auto" />
          </Link>
        </div>
        <nav className="hidden md:flex items-center gap-8">
          {navigation.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "text-base font-medium transition-all hover:text-blue-600",
                pathname === item.href ? "text-blue-600 font-semibold" : "text-gray-700 hover:scale-105",
              )}
            >
              {item.name}
            </Link>
          ))}
        </nav>
        <div className="hidden md:flex items-center gap-3">
          {!authLoaded ? (
            <div className="h-10 w-32 rounded-md bg-gray-200 animate-pulse" />
          ) : isAuthenticated ? (
            <>
              <Button
                variant="outline"
                className="font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50"
                onClick={() => setMessageOpen(true)}
              >
                Nachrichten
                {pendingInvites.length > 0 && (
                  <Badge className="ml-2 bg-blue-600 text-white hover:bg-blue-600">{pendingInvites.length}</Badge>
                )}
              </Button>
              <Button
                variant="ghost"
                className="font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "Abmelden..." : "Abmelden"}
              </Button>
            </>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                className="font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50"
              >
                <Link href="/login">Anmelden</Link>
              </Button>
              <Button
                asChild
                className="bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-200 transition-all hover:translate-y-[-2px]"
              >
                <Link href="/register">Registrieren</Link>
              </Button>
            </>
          )}
        </div>
      </div>

      <Dialog open={messageOpen} onOpenChange={(open) => setMessageOpen(open)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Nachrichten</DialogTitle>
            <DialogDescription></DialogDescription>
          </DialogHeader>
          {!isAuthenticated ? (
            <p className="text-sm text-muted-foreground">
              Bitte melde dich an, um deine Einladungen zu sehen.
            </p>
          ) : (
            <div className="space-y-4">
              {inviteError && <p className="text-sm text-destructive">{inviteError}</p>}
              {invitesLoading && (
                <div className="h-20 rounded-xl border bg-gray-50 animate-pulse" aria-hidden />
              )}
              {!invitesLoading && pendingInvites.length === 0 && !inviteError && (
                <p className="text-sm text-muted-foreground">Keine offenen Einladungen.</p>
              )}
              {pendingInvites.length > 0 && (
                <ScrollArea className="max-h-[60vh] pr-4">
                  <div className="space-y-4">
                    {pendingInvites.map((invite) => (
                      <div key={invite.invite_id} className="rounded-xl border p-4 space-y-2">
                        <div>
                          <p className="text-lg font-semibold">
                            Raum {invite.room_code}
                            {invite.room_name ? ` · ${invite.room_name}` : ""}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {formatInviteRange(invite.start_time, invite.end_time)}
                          </p>
                          <p className="text-sm text-muted-foreground">{invite.purpose}</p>
                          {invite.recurring_note ? (
                            <p className="text-xs text-blue-700 font-semibold">{invite.recurring_note}</p>
                          ) : invite.recurrence_end ? (
                            <p className="text-xs text-blue-700">
                              Serienbuchung bis {new Date(invite.recurrence_end).toLocaleDateString("de-DE")}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-col gap-2 md:flex-row">
                          <Button
                            className="bg-green-600 hover:bg-green-700"
                            disabled={inviteActionCode === invite.invite_code}
                            onClick={() => handleInviteDecision(invite.invite_code, "accept")}
                          >
                            {inviteActionCode === invite.invite_code ? "Aktualisiere..." : invite.recurrence_id ? "Serie annehmen" : "Annehmen"}
                          </Button>
                          <Button
                            variant="outline"
                            disabled={inviteActionCode === invite.invite_code}
                            onClick={() => handleInviteDecision(invite.invite_code, "decline")}
                          >
                            {invite.recurrence_id ? "Serie ablehnen" : "Ablehnen"}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </header>
  )
}

