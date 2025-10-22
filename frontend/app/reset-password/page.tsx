"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/use-toast"
import { validatePassword } from "@/lib/password-policy"

export default function ResetPasswordPage() {
  const searchParams = useSearchParams()
  const token = searchParams.get("token")
  const { toast } = useToast()
  const router = useRouter()

  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [tokenMissing, setTokenMissing] = useState(false)

  useEffect(() => {
    if (!token) {
      setTokenMissing(true)
    }
  }, [token])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!token) {
      toast({ variant: "destructive", title: "Token fehlt", description: "Der Link ist ungueltig." })
      return
    }

    if (!newPassword || !confirmPassword) {
      toast({ variant: "destructive", title: "Bitte beide Felder ausfuellen." })
      return
    }

    if (newPassword !== confirmPassword) {
      toast({ variant: "destructive", title: "Passwoerter stimmen nicht ueberein." })
      return
    }

    const passwordError = validatePassword(newPassword)
    if (passwordError) {
      toast({
        variant: "destructive",
        title: "Passwort entspricht nicht den Anforderungen",
        description: passwordError,
      })
      return
    }

    setIsSubmitting(true)
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: newPassword }),
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        const message = (payload as { detail?: string; message?: string } | null)?.detail ?? payload?.message
        toast({
          variant: "destructive",
          title: "Zuruecksetzen fehlgeschlagen",
          description: message ?? "Bitte versuche es spaeter erneut.",
        })
        return
      }

      toast({
        title: "Passwort aktualisiert",
        description: "Du kannst dich jetzt mit deinem neuen Passwort anmelden.",
      })
      setNewPassword("")
      setConfirmPassword("")
      router.push("/login")
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Server nicht erreichbar",
        description: "Bitte versuche es spaeter erneut.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (tokenMissing) {
    return (
      <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <CardTitle className="text-2xl font-bold">Link ungueltig</CardTitle>
            <CardDescription>
              Der Link zum Zuruecksetzen ist ungueltig oder enthaelt keinen Token. Fordere bitte einen neuen Link an.
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col space-y-4">
            <Button className="w-full bg-blue-600 hover:bg-blue-700" onClick={() => router.push("/forgot-password")}>
              Neuen Link anfordern
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">Neues Passwort setzen</CardTitle>
          <CardDescription>Gib dein neues Passwort ein und bestaetige es.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">Neues Passwort</Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Passwort bestaetigen</Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isSubmitting}>
              {isSubmitting ? "Speichere..." : "Passwort aktualisieren"}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="flex flex-col space-y-4">
          <div className="text-sm text-center text-muted-foreground">
            Du erinnerst dich wieder?{" "}
            <Link href="/login" className="text-blue-600 hover:underline">
              Zurueck zum Login
            </Link>
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}
