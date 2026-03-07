"use client"

import type React from "react"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"
import { validatePassword } from "@/lib/password-policy"

export default function RegisterPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  //weiterleiten zur nächsten Seite 
  const router = useRouter()
  const { toast } = useToast()

//Button wird submitted und form-Element gespeichert, also alle Daten die zu dem submit gehören
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault() // Seite soll nicht neuladen

    const form = e.currentTarget
    const formData = new FormData(form)
    const email = formData.get("email")?.toString().trim() ?? ""
    const password = formData.get("password")?.toString() ?? ""
    const confirmPassword = formData.get("confirm_password")?.toString() ?? ""

    // Debug-Log: sollte immer erscheinen, sobald Formular abgeschickt wurde
    console.log("[Register] Submit gestartet", { email })

    // Pflichtfelder checken
    if (!email || !password) {
      toast({ variant: "destructive", title: "Bitte E-Mail und Passwort ausfüllen." })
      return
    }

    const passwordError = validatePassword(password)
    if (passwordError) {
      toast({
        variant: "destructive",
        title: "Passwort entspricht nicht den Anforderungen",
        description: passwordError,
      })
      return
    }

    // Passwörter müssen übereinstimmen
    if (password !== confirmPassword) {
      toast({ variant: "destructive", title: "Passwörter stimmen nicht überein." })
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
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          first_name: null, // optional, werden später aus der Mail gezogen, oder Tabelle wird angepasst
          last_name: null,
        }),
      })

      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        const message = (payload as { detail?: string; message?: string } | null)?.detail ?? payload?.message
        toast({
          variant: "destructive",
          title: "Registrierung fehlgeschlagen",
          description: message ?? "Bitte überprüfe deine Eingaben und versuche es erneut.",
        })
        return
      }

      // Erfolgsfall: Formular leeren und weiter zum Login
      form.reset()
      const registrationNote =
        (payload as { registration_note?: string } | null)?.registration_note?.trim() || null
      if (registrationNote) {
        toast({
          title: "Prof/Mitarbeiter angelegt",
          description: registrationNote,
        })
      }
      toast({
        title: "Bestätigung erforderlich",
        description: "Wir haben dir einen Bestätigungslink geschickt. Bitte bestätige deine E-Mail-Adresse, bevor du dich anmeldest.",
      })
      router.push("/login")
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Server nicht erreichbar",
        description: "Versuche es später erneut.",
      })
      return
    } finally {
      setIsLoading(false)
    }
  }


  return (
    <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">Registrieren</CardTitle>
          <CardDescription>Erstelle ein neues Konto für die Webseite</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="register-email">E-Mail-Adresse</Label>
              <Input
                id="register-email"
                name="email"
                type="email"
                placeholder="z.B. max.muster@stud.hs-bochum.de"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="register-password">Passwort</Label>
              <Input id="register-password" name="password" type={showPassword ? "text" : "password"} required />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto px-0 text-sm text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? "Passwort verbergen" : "Passwort anzeigen"}
              </Button>
            </div>
            <div className="space-y-2">
              <Label htmlFor="register-password-repeat">Passwort wiederholen</Label>
              <Input
                id="register-password-repeat"
                name="confirm_password"
                type={showConfirmPassword ? "text" : "password"}
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto px-0 text-sm text-muted-foreground hover:text-foreground"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
              >
                {showConfirmPassword ? "Passwort verbergen" : "Passwort anzeigen"}
              </Button>
            </div>
            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
              {isLoading ? "Registrierung läuft..." : "Registrieren"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex flex-col space-y-4">
          <div className="text-sm text-center text-muted-foreground">
            Bereits ein Konto?{" "}
            <Link href="/login" className="text-blue-600 hover:underline">
              Anmelden
            </Link>
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
