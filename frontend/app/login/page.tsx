"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"

// Helper to check login status (client-side, uses localStorage/session or a simple API call)
async function checkIsLoggedIn(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/me", { credentials: "include" })
    if (response.ok) {
      const payload = await response.json()
      return !!payload?.email // or other field
    }
    return false
  } catch {
    return false
  }
}

export default function LoginPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [pendingEmail, setPendingEmail] = useState<string>("")
  const [canResend, setCanResend] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState<null | boolean>(null)
  const router = useRouter()
  const { toast } = useToast()

  // Check login state at mount
  useEffect(() => {
    let unmounted = false
    checkIsLoggedIn().then((loggedIn) => {
      if (!unmounted) {
        setIsLoggedIn(loggedIn)
      }
    })
    return () => { unmounted = true }
  }, [])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const form = e.currentTarget
    const formData = new FormData(form)
    const email = formData.get("email")?.toString().trim() ?? ""
    const password = formData.get("password")?.toString() ?? ""

    setPendingEmail(email)
    if (!email || !password) {
      toast({ variant: "destructive", title: "Bitte E-Mail und Passwort ausfüllen." })
      return
    }

    const validDomains = ["@stud.hs-bochum.de", "@hs-bochum.de"]
    if (!validDomains.some((domain) => email.endsWith(domain))) {
      toast({
        variant: "destructive",
        title: "Ungültige E-Mail-Adresse",
        description: "Bitte nutze deine Hochschuladresse (…@stud.hs-bochum.de oder …@hs-bochum.de).",
      })
      return
    }

    setIsLoading(true)
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })

      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        const message =
          (payload as { detail?: string; message?: string } | null)?.detail ?? payload?.message
        const fallback = "Bitte überprüfe deine Eingaben und versuche es erneut."
        setCanResend(false)

        if (response.status === 403 && message?.toLowerCase().includes("bestätigt")) {
          setCanResend(true)
          toast({
            title: "E-Mail noch nicht bestätigt",
            description: "Bitte bestätige deine E-Mail-Adresse über den Link in deinem Postfach.",
            variant: "destructive",
          })
        } else if (response.status === 403 && message?.toLowerCase().includes("deaktiviert")) {
          toast({
            variant: "destructive",
            title: "Konto gesperrt",
            description: message ?? fallback,
          })
        } else {
          toast({
            variant: "destructive",
            title: "Anmeldung fehlgeschlagen",
            description: message ?? fallback,
          })
        }
        return
      }

      form.reset()
      toast({ title: "Anmeldung erfolgreich", description: "Willkommen zurück!" })
      router.push("/") // Zielseite anpassen
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Server nicht erreichbar",
        description: "Versuche es später erneut.",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleResend = async () => {
    if (!pendingEmail) {
      toast({ variant: "destructive", title: "Bitte gib zuerst deine E-Mail an." })
      return
    }

    try {
      const response = await fetch("/api/auth/resend-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingEmail }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        const message = (payload as { detail?: string; message?: string } | null)?.detail ?? payload?.message
        toast({
          variant: "destructive",
          title: "Senden fehlgeschlagen",
          description: message ?? "Bitte versuche es später erneut.",
        })
        return
      }

      toast({
        title: "Link erneut gesendet",
        description: "Bitte prüfe dein Postfach.",
      })
      setCanResend(false)
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Server nicht erreichbar",
        description: "Versuche es später erneut.",
      })
    }
  }

  // Zeige nichts, während Login-Status abgefragt wird
  if (isLoggedIn === null) {
    return null
  }

  // Wenn schon eingeloggt, Hinweis anzeigen und KEIN Login-Formular anzeigen
  if (isLoggedIn) {
    return (
      <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <CardTitle className="text-2xl font-bold">Bereits angemeldet</CardTitle>
            <CardDescription>Du bist bereits eingeloggt.</CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col space-y-4">
            <Button className="w-full bg-blue-600 hover:bg-blue-700" onClick={() => router.push("/")}>
              Zur Startseite
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  // Nicht eingeloggt: Formular normal anzeigen
  return (
    <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">Anmelden</CardTitle>
          <CardDescription>Melde dich mit deinen Zugangsdaten an</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="login-email">E-Mail-Adresse</Label>
              <Input
                id="login-email"
                name="email"
                type="email"
                placeholder="z.B. max.muster@stud.hs-bochum.de"
                onChange={(event) => setPendingEmail(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password">Passwort</Label>
                <Link href="/forgot-password" className="text-sm text-blue-600 hover:underline">
                  Passwort vergessen?
                </Link>
              </div>
              <Input id="login-password" name="password" type="password" required />
            </div>
            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
              {isLoading ? "Anmeldung läuft..." : "Anmelden"}
            </Button>
            {canResend && (
              <Button type="button" variant="outline" className="w-full" onClick={handleResend}>
                Bestätigungslink erneut senden
              </Button>
            )}
          </form>
        </CardContent>
        <CardFooter className="flex flex-col space-y-4">
          <div className="text-sm text-center text-muted-foreground">
            Noch kein Konto?{" "}
            <Link href="/register" className="text-blue-600 hover:underline">
              Registrieren
            </Link>
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
