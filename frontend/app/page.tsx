"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import Image from "next/image"
import Link from "next/link"
import { BookOpen, Building2, Calendar, Clock, Users, ArrowRight } from "lucide-react"

type Item = { id: number; name: string };

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function fetchItems(): Promise<Item[]> {
  const res = await fetch(`${API}/items`);
  if (!res.ok) throw new Error("Failed to fetch");
  return res.json();
}

async function postItem(name: string): Promise<Item> {
  const res = await fetch(`${API}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Failed to create");
  return res.json();
}


export default function Home() {
  return (
    <div className="overflow-hidden">
      {/* Hero Section with gradient background */}
      <section className="relative py-20 md:py-32 overflow-hidden bg-gradient-to-br from-blue-50 via-white to-blue-50">
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.2] pointer-events-none"></div>
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-200 rounded-full filter blur-3xl opacity-20"></div>
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-blue-300 rounded-full filter blur-3xl opacity-20"></div>

        <div className="container mx-auto px-4 relative">
          <div className="flex flex-col md:flex-row items-center gap-12">
            <div className="flex-1 space-y-8">
              <div className="inline-block px-4 py-2 bg-blue-100 text-blue-800 rounded-full text-sm font-medium mb-2 animate-fade-in">
                Neu: CampusSpace Beta ist jetzt verfügbar!
              </div>
              <h1 className="text-5xl md:text-7xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-blue-500">
                Dein smarter Raumfinder
              </h1>
              <p className="text-xl md:text-2xl text-gray-600 max-w-xl">
                Finde schnell und einfach freie Räume, überprüfe deren Ausstattung und reserviere sie für deine
                Lerngruppe.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 pt-4">
                <Button
                  asChild
                  size="lg"
                  className="bg-blue-600 hover:bg-blue-700 rounded-xl text-lg px-8 py-6 shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
                >
                  <Link href="/rooms">Räume finden</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="rounded-xl text-lg px-8 py-6 border-2 hover:bg-blue-50 transition-all"
                >
                  <Link href="/login">Anmelden</Link>
                </Button>
              </div>
            </div>
            <div className="flex-1 flex justify-center items-center relative">
              <div className="absolute inset-0 bg-blue-600 rounded-full filter blur-3xl opacity-10 scale-75"></div>
              <div className="relative z-10 transform hover:scale-105 transition-transform duration-500 hover:rotate-3">
                <Image
                  src="/logo.png"
                  alt="CampusSpace Logo"
                  width={400}
                  height={400}
                  className="object-contain drop-shadow-xl"
                  priority
                />
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8 mt-20 bg-white/80 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-gray-100">
            <div className="text-center">
              <p className="text-3xl md:text-4xl font-bold text-blue-600">500+</p>
              <p className="text-gray-600">Verfügbare Räume</p>
            </div>
            <div className="text-center">
              <p className="text-3xl md:text-4xl font-bold text-blue-600">1.2k</p>
              <p className="text-gray-600">Aktive Nutzer</p>
            </div>
            <div className="text-center">
              <p className="text-3xl md:text-4xl font-bold text-blue-600">98%</p>
              <p className="text-gray-600">Zufriedenheit</p>
            </div>
            <div className="text-center">
              <p className="text-3xl md:text-4xl font-bold text-blue-600">24/7</p>
              <p className="text-gray-600">Verfügbarkeit</p>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section with cards that pop */}
      <section className="py-20 md:py-32 bg-white">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-blue-500">
              Alles was du brauchst
            </h2>
            <p className="text-xl text-gray-600">
              CampusSpace bietet dir alle Funktionen, die du für eine effiziente Raumnutzung benötigst.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12">
            <div className="group">
              <Card className="overflow-hidden h-full border-0 bg-gradient-to-br from-white to-blue-50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:translate-y-[-8px]">
                <CardHeader className="pb-0">
                  <div className="w-14 h-14 rounded-2xl bg-blue-100 flex items-center justify-center mb-6 group-hover:bg-blue-600 group-hover:text-white transition-colors duration-300">
                    <Clock className="h-7 w-7 text-blue-600 group-hover:text-white transition-colors duration-300" />
                  </div>
                  <CardTitle className="text-2xl font-bold">Echtzeit-Verfügbarkeit</CardTitle>
                  <CardDescription className="text-base mt-2">
                    Sieh in Echtzeit, welche Räume gerade frei sind
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <p className="text-gray-600">
                    Keine Zeit verschwenden mit der Suche nach freien Räumen. CampusSpace zeigt dir sofort, welche Räume
                    verfügbar sind.
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="group md:mt-12">
              <Card className="overflow-hidden h-full border-0 bg-gradient-to-br from-white to-blue-50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:translate-y-[-8px]">
                <CardHeader className="pb-0">
                  <div className="w-14 h-14 rounded-2xl bg-blue-100 flex items-center justify-center mb-6 group-hover:bg-blue-600 group-hover:text-white transition-colors duration-300">
                    <Building2 className="h-7 w-7 text-blue-600 group-hover:text-white transition-colors duration-300" />
                  </div>
                  <CardTitle className="text-2xl font-bold">Raumdetails</CardTitle>
                  <CardDescription className="text-base mt-2">
                    Alle Informationen zur Ausstattung auf einen Blick
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <p className="text-gray-600">
                    Beamer, HDMI-Anschlüsse, Sitzplätze – erfahre alles über die Ausstattung, bevor du den Raum buchst.
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="group">
              <Card className="overflow-hidden h-full border-0 bg-gradient-to-br from-white to-blue-50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:translate-y-[-8px]">
                <CardHeader className="pb-0">
                  <div className="w-14 h-14 rounded-2xl bg-blue-100 flex items-center justify-center mb-6 group-hover:bg-blue-600 group-hover:text-white transition-colors duration-300">
                    <Users className="h-7 w-7 text-blue-600 group-hover:text-white transition-colors duration-300" />
                  </div>
                  <CardTitle className="text-2xl font-bold">Lerngruppen</CardTitle>
                  <CardDescription className="text-base mt-2">Erstelle Lerngruppen und lade andere ein</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <p className="text-gray-600">
                    Plane gemeinsame Lernzeiten und erlaube anderen Studierenden, deiner Lerngruppe beizutreten.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* How it works section */}
      <section className="py-20 md:py-32 bg-gradient-to-br from-blue-50 via-white to-blue-50 relative overflow-hidden">
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.2] pointer-events-none"></div>
        <div className="container mx-auto px-4 relative">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-blue-500">
              So funktioniert's
            </h2>
            <p className="text-xl text-gray-600">In nur wenigen Schritten zum perfekten Lernraum</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 relative">
            {/* Connecting line */}
            <div className="hidden md:block absolute top-1/2 left-0 right-0 h-1 bg-gradient-to-r from-blue-200 via-blue-400 to-blue-200 transform -translate-y-1/2 z-0"></div>

            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center mb-6 shadow-xl border-2 border-blue-100">
                <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-xl">
                  1
                </div>
              </div>
              <h3 className="text-2xl font-bold mb-4">Raum finden</h3>
              <p className="text-gray-600">
                Nutze die Suchfunktion oder den interaktiven Gebäudeplan, um den perfekten Raum zu finden.
              </p>
            </div>

            <div className="relative z-10 flex flex-col items-center text-center md:mt-16">
              <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center mb-6 shadow-xl border-2 border-blue-100">
                <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-xl">
                  2
                </div>
              </div>
              <h3 className="text-2xl font-bold mb-4">Details prüfen</h3>
              <p className="text-gray-600">
                Überprüfe die Ausstattung und Verfügbarkeit des Raums, um sicherzustellen, dass er deinen Anforderungen
                entspricht.
              </p>
            </div>

            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center mb-6 shadow-xl border-2 border-blue-100">
                <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-xl">
                  3
                </div>
              </div>
              <h3 className="text-2xl font-bold mb-4">Raum buchen</h3>
              <p className="text-gray-600">
                Buche den Raum für deine Lerngruppe und lade andere Studierende ein, teilzunehmen.
              </p>
            </div>
          </div>

          <div className="text-center mt-16">
            <Button
              asChild
              size="lg"
              className="bg-blue-600 hover:bg-blue-700 rounded-xl text-lg px-8 py-6 shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
            >
              <Link href="/rooms" className="flex items-center gap-2">
                Jetzt loslegen <ArrowRight className="h-5 w-5" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* User Types Section with overlapping cards */}
      <section className="py-20 md:py-32 bg-white relative">
        <div className="container mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-blue-500">
              Für wen ist CampusSpace?
            </h2>
            <p className="text-xl text-gray-600">Maßgeschneiderte Funktionen für Studierende und Lehrende</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-16 relative">
            <div className="relative z-10">
              <Card className="overflow-hidden border-0 shadow-xl hover:shadow-2xl transition-all duration-300 bg-gradient-to-br from-white to-blue-50">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600 opacity-10 rounded-bl-full"></div>
                <CardHeader>
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center">
                      <BookOpen className="h-6 w-6 text-blue-600" />
                    </div>
                    <CardTitle className="text-2xl font-bold">Für Studierende</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  <ul className="space-y-4">
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Wochenplaner mit Anzeige der eigenen Kurse</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Automatische Integration von Moodle-Kursen</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Mail-Erinnerungen an Pflichtveranstaltungen</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Favoritenfunktion für Lieblingsräume</span>
                    </li>
                  </ul>
                </CardContent>
                <CardFooter>
                  <Button
                    asChild
                    className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl py-6 text-lg shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
                  >
                    <Link href="/student-signup">Als Student:in registrieren</Link>
                  </Button>
                </CardFooter>
              </Card>
            </div>

            <div className="relative z-10 md:mt-12">
              <Card className="overflow-hidden border-0 shadow-xl hover:shadow-2xl transition-all duration-300 bg-gradient-to-br from-white to-blue-50">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600 opacity-10 rounded-bl-full"></div>
                <CardHeader>
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center">
                      <Calendar className="h-6 w-6 text-blue-600" />
                    </div>
                    <CardTitle className="text-2xl font-bold">Für Lehrende</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  <ul className="space-y-4">
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Schnelle Raumübersicht für Veranstaltungen</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Prüfung der Raumkapazität und Ausstattung</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Einfache Raumplanung und -buchung</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-blue-600 font-bold text-sm">✓</span>
                      </div>
                      <span className="text-lg">Semesterweise Buchungsverwaltung</span>
                    </li>
                  </ul>
                </CardContent>
                <CardFooter>
                  <Button
                    asChild
                    className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl py-6 text-lg shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
                  >
                    <Link href="/faculty-signup">Als Lehrende:r registrieren</Link>
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials section */}
      <section className="py-20 md:py-32 bg-gradient-to-br from-blue-50 via-white to-blue-50 relative overflow-hidden">
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.2] pointer-events-none"></div>
        <div className="container mx-auto px-4 relative">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl md:text-5xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-blue-700 to-blue-500">
              Was unsere Nutzer sagen
            </h2>
            <p className="text-xl text-gray-600">Erfahrungen von Studierenden und Lehrenden mit CampusSpace</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <Card className="overflow-hidden border-0 shadow-xl bg-white">
              <CardContent className="p-8">
                <div className="flex items-center gap-2 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="w-5 h-5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-gray-600 mb-6">
                  "CampusSpace hat mir so viel Zeit gespart! Früher musste ich durch die ganze Uni laufen, um einen
                  freien Raum zu finden. Jetzt sehe ich auf einen Blick, wo ich lernen kann."
                </p>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                    <span className="text-blue-600 font-bold">LM</span>
                  </div>
                  <div>
                    <p className="font-semibold">Lisa Müller</p>
                    <p className="text-sm text-gray-500">Informatik, 4. Semester</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden border-0 shadow-xl bg-white md:translate-y-8">
              <CardContent className="p-8">
                <div className="flex items-center gap-2 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="w-5 h-5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-gray-600 mb-6">
                  "Als Professor schätze ich die einfache Raumplanung sehr. Die Übersicht über die Ausstattung hilft
                  mir, den richtigen Raum für meine Vorlesungen zu finden."
                </p>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                    <span className="text-blue-600 font-bold">TS</span>
                  </div>
                  <div>
                    <p className="font-semibold">Prof. Dr. Thomas Schmidt</p>
                    <p className="text-sm text-gray-500">Fakultät für Elektrotechnik</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden border-0 shadow-xl bg-white">
              <CardContent className="p-8">
                <div className="flex items-center gap-2 mb-4">
                  {[...Array(5)].map((_, i) => (
                    <svg key={i} className="w-5 h-5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <p className="text-gray-600 mb-6">
                  "Die Lerngruppen-Funktion ist genial! Ich habe so viele neue Leute kennengelernt und wir motivieren
                  uns gegenseitig beim Lernen."
                </p>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                    <span className="text-blue-600 font-bold">MK</span>
                  </div>
                  <div>
                    <p className="font-semibold">Max Krause</p>
                    <p className="text-sm text-gray-500">Maschinenbau, 6. Semester</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 md:py-32 bg-blue-600 relative overflow-hidden">
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.1] pointer-events-none"></div>
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500 rounded-full filter blur-3xl opacity-30"></div>
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-blue-700 rounded-full filter blur-3xl opacity-30"></div>

        <div className="container mx-auto px-4 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl md:text-5xl font-bold mb-6 text-white">
              Bereit, den perfekten Lernraum zu finden?
            </h2>
            <p className="text-xl text-blue-100 mb-10">
              Registriere dich jetzt und entdecke alle Vorteile von CampusSpace.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button
                asChild
                size="lg"
                className="bg-white text-blue-600 hover:bg-blue-50 rounded-xl text-lg px-8 py-6 shadow-lg transition-all hover:translate-y-[-2px]"
              >
                <Link href="/register">Jetzt registrieren</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="text-white border-white hover:bg-blue-500 rounded-xl text-lg px-8 py-6 transition-all"
              >
                <Link href="/rooms">Räume entdecken</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
      {/* Demo backend connection section */}
      <section className="py-20 md:py-32 bg-gray-50">
        <div className="container mx-auto px-4">
          <h2 className="text-2xl font-bold mb-4">Test Backend Verbindung</h2>
          <p className="mb-6 text-gray-600">
            Hier kannst du Daten von deinem Python/FastAPI Backend laden.
          </p>

          <BackendDemo />
        </div>
      </section>
    </div>
  )
}

function BackendDemo() {
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchItems()
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  async function addItem() {
    if (!name.trim()) return;
    const created = await postItem(name.trim());
    setItems(prev => [...prev, created]);
    setName("");
  }

  return (
    <div className="bg-white rounded-xl shadow p-6 space-y-4">
      <div className="flex gap-2">
        <input
          className="flex-1 border rounded px-3 py-2"
          placeholder="Neues Item"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button onClick={addItem} className="bg-blue-600 text-white">
          Hinzufügen
        </Button>
      </div>

      {loading ? (
        <p>Lade Daten...</p>
      ) : (
        <ul className="list-disc pl-6 space-y-1">
          {items.map((i) => (
            <li key={i.id}>{i.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

