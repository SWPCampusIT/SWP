"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"

import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/use-toast"

type Status = "idle" | "pending" | "success" | "error"

export default function ConfirmEmailPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [status, setStatus] = useState<Status>("idle")
  const [message, setMessage] = useState<string>("")

  useEffect(() => {
    const token = searchParams.get("token")
    if (!token) {
      setStatus("error")
      setMessage("Der Bestätigungslink ist ungültig.")
      return
    }

    const confirmEmail = async () => {
      setStatus("pending")
      try {
        const response = await fetch("/api/auth/confirm-email?token=" + encodeURIComponent(token), {
          method: "GET",
          cache: "no-store",
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) {
          setStatus("error")
          setMessage((data as { detail?: string } | null)?.detail ?? "Bestätigung fehlgeschlagen.")
          return
        }

        setStatus("success")
        setMessage((data as { message?: string } | null)?.message ?? "E-Mail wurde bestätigt.")
        toast({
          title: "E-Mail bestätigt",
          description: "Du kannst dich jetzt anmelden.",
        })
      } catch (error) {
        setStatus("error")
        setMessage("Der Server konnte nicht erreicht werden.")
      }
    }

    confirmEmail()
  }, [searchParams])

  const renderContent = () => {
    switch (status) {
      case "pending":
        return <p className="text-muted-foreground">Bestätige deine E-Mail-Adresse …</p>
      case "success":
        return <p className="text-green-600">{message}</p>
      case "error":
        return <p className="text-destructive">{message}</p>
      default:
        return null
    }
  }

  return (
    <div className="container mx-auto flex min-h-[calc(100vh-4rem)] items-center justify-center py-8">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>E-Mail-Bestätigung</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {renderContent()}
          {status === "success" && (
            <Button asChild className="bg-blue-600 hover:bg-blue-700">
              <Link href="/login">Jetzt anmelden</Link>
            </Button>
          )}
          {status === "error" && (
            <Button variant="outline" onClick={() => router.push("/login")}>
              Zur Anmeldung
            </Button>
          )}
        </CardContent>
        <CardFooter className="text-sm text-muted-foreground">
          Falls du Probleme hast, kannst du den Link auf der Login-Seite erneut anfordern.
        </CardFooter>
      </Card>
    </div>
  )
}
