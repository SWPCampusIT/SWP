"use client"

import type React from "react"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import Link from "next/link"

export default function RegisterPage() {
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    // Simuliere Registrierung
    setTimeout(() => {
      setIsLoading(false)
    }, 1500)
  }

  return (
    <div className="container mx-auto flex items-center justify-center min-h-[calc(100vh-4rem)] py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold">Registrieren</CardTitle>
          <CardDescription>Erstelle ein neues Konto für die Webseite</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="student">
            <TabsList className="grid w-full grid-cols-2 mb-4">
              <TabsTrigger value="student">Studierende</TabsTrigger>
              <TabsTrigger value="faculty">Lehrende</TabsTrigger>
            </TabsList>

            <TabsContent value="student">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="student-id">Matrikelnummer</Label>
                  <Input id="student-id" placeholder="z.B. 123456" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="student-email">E-Mail-Adresse</Label>
                  <Input id="student-email" type="email" placeholder="z.B. max.mustermann@uni.de" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="student-password">Passwort</Label>
                  <Input id="student-password" type="password" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="student-password-repeat">Passwort wiederholen</Label>
                  <Input id="student-password-repeat" type="password" required />
                </div>
                <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
                  {isLoading ? "Registrierung läuft..." : "Registrieren"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="faculty">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="faculty-id">Kennung</Label>
                  <Input id="faculty-id" placeholder="z.B. prof.mustermann" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="faculty-email">E-Mail-Adresse</Label>
                  <Input id="faculty-email" type="email" placeholder="z.B. prof.mustermann@uni.de" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="faculty-password">Passwort</Label>
                  <Input id="faculty-password" type="password" required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="faculty-password-repeat">Passwort wiederholen</Label>
                  <Input id="faculty-password-repeat" type="password" required />
                </div>
                <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isLoading}>
                  {isLoading ? "Registrierung läuft..." : "Registrieren"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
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