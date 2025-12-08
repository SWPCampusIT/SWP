"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import Image from "next/image";
import Link from "next/link";
import { BookOpen, Building2, Calendar, Clock, Users, ArrowRight } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

// Helper-Funktion für Login-Check
async function checkIsLoggedIn(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/me", { credentials: "include" });
    if (response.ok) {
      const payload = await response.json();
      return !!payload?.email;
    }
    return false;
  } catch {
    return false;
  }
}

type InviteSummary = {
  invite_id: number;
  invite_code: string;
  room_code: string;
  room_name: string | null;
  building_code: string;
  floor: number;
  start_time: string;
  end_time: string;
  purpose: string;
  description: string | null;
  status: string;
};

export default function Home() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  // Stats-State und UseEffect
  const [stats, setStats] = useState<{
    rooms: number | null;
    users: number | null;
    satisfaction: number | null;
    availability: string | null;
  } | null>(null);
  const [pendingInvites, setPendingInvites] = useState<InviteSummary[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [inviteActionCode, setInviteActionCode] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    fetch("/api/stats")
      .then((res) => res.json())
      .then((data) => setStats(data))
      .catch((err) => console.error("Fehler beim Laden der Stats:", err));
  }, []);

  useEffect(() => {
    let active = true;
    checkIsLoggedIn().then((loggedIn) => {
      if (active) setIsLoggedIn(loggedIn);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isLoggedIn) {
      setPendingInvites([]);
      return;
    }
    let cancelled = false;
    setInvitesLoading(true);
    fetch("/api/bookings/invites", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.detail || "Einladungen konnten nicht geladen werden.");
        }
        return body;
      })
      .then((data) => {
        if (cancelled) return;
        const invites = (data?.invites ?? []) as InviteSummary[];
        const pendingOnly = invites.filter((invite) => invite.status === "pending");
        setPendingInvites(pendingOnly);
        setInviteError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Fehler beim Laden der Einladungen:", error);
        setPendingInvites([]);
        setInviteError(error instanceof Error ? error.message : "Unbekannter Fehler beim Laden der Einladungen.");
      })
      .finally(() => {
        if (!cancelled) {
          setInvitesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  const handleInviteDecision = async (inviteCode: string, action: "accept" | "decline") => {
    setInviteActionCode(inviteCode);
    try {
      const response = await fetch(`/api/bookings/invites/${encodeURIComponent(inviteCode)}/${action}`, {
        method: "POST",
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.detail || "Aktion konnte nicht ausgeführt werden.");
      }
      setPendingInvites((prev) => prev.filter((invite) => invite.invite_code !== inviteCode));
      setInviteError(null);
      toast({
        title: action === "accept" ? "Einladung angenommen" : "Einladung abgelehnt",
        description:
          action === "accept"
            ? "Der Raum erscheint jetzt in deinen Buchungen."
            : "Die Einladung wurde erfolgreich abgelehnt.",
      });
    } catch (error) {
      console.error("Fehler beim Aktualisieren der Einladung:", error);
      setInviteError(error instanceof Error ? error.message : "Einladung konnte nicht aktualisiert werden.");
      toast({
        title: "Aktion fehlgeschlagen",
        description: error instanceof Error ? error.message : "Bitte versuche es erneut.",
        variant: "destructive",
      });
    } finally {
      setInviteActionCode(null);
    }
  };

  if (isLoggedIn === null) return null; // Ladezustand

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
                {isLoggedIn ? (
                  <Button
                    disabled
                    size="lg"
                    variant="outline"
                    className="rounded-xl text-lg px-8 py-6 border-2 cursor-default text-blue-600 bg-blue-50"
                  >
                    Bereits eingeloggt
                  </Button>
                ) : (
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="rounded-xl text-lg px-8 py-6 border-2 hover:bg-blue-50 transition-all"
                  >
                    <Link href="/login">Anmelden</Link>
                  </Button>
                )}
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

          

          {/* Optional: Ladezustand für die Statistiken */}
          {!stats ? (
            <p className="text-center text-gray-500 mt-8">Lade Statistiken...</p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-8 mt-20 bg-white/80 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-gray-100">
              <div className="text-center">
                <p className="text-3xl md:text-4xl font-bold text-blue-600">
                  {stats ? stats.rooms ?? "…" : "…"}
                </p>
                <p className="text-gray-600">Verfügbare Räume</p>
              </div>
              <div className="text-center">
                <p className="text-3xl md:text-4xl font-bold text-blue-600">
                  {stats ? stats.users ?? "…" : "…"}
                </p>
                <p className="text-gray-600">Aktive Nutzer</p>
              </div>
              <div className="text-center">
                <p className="text-3xl md:text-4xl font-bold text-blue-600">
                  {stats ? `${stats.satisfaction ?? 0}%` : "…"}
                </p>
                <p className="text-gray-600">Zufriedenheit</p>
              </div>
              <div className="text-center">
                <p className="text-3xl md:text-4xl font-bold text-blue-600">
                  {stats ? stats.availability ?? "…" : "…"}
                </p>
                <p className="text-gray-600">Verfügbarkeit</p>
              </div>
            </div>
          )}
        </div>
      </section>

      {isLoggedIn && (pendingInvites.length > 0 || invitesLoading || inviteError) && (
        <section className="container mx-auto px-4 -mt-12 relative z-10">
          <div className="rounded-2xl border bg-white shadow-xl p-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
              <div>
                <h2 className="text-2xl font-semibold">Einladungen</h2>
                <p className="text-sm text-muted-foreground">
                  Anfragen deiner Kontakte. Du kannst sie direkt hier annehmen oder ablehnen.
                </p>
              </div>
              <div className="text-sm text-muted-foreground">
                {invitesLoading
                  ? "Einladungen werden geladen..."
                  : pendingInvites.length === 0
                    ? "Keine offenen Einladungen."
                    : `${pendingInvites.length} offene Einladungen`}
              </div>
            </div>

            {inviteError && <p className="mb-3 text-sm text-destructive">{inviteError}</p>}

            <div className="space-y-4">
              {invitesLoading && (
                <div className="h-24 animate-pulse rounded-xl border bg-gray-50" aria-hidden />
              )}
              {!invitesLoading && pendingInvites.length === 0 && !inviteError && (
                <p className="text-sm text-muted-foreground">Aktuell liegen keine Einladungen vor.</p>
              )}
              {pendingInvites.map((invite) => (
                <div
                  key={invite.invite_id}
                  className="rounded-xl border p-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between"
                >
                  <div>
                    <p className="text-lg font-semibold">
                      Raum {invite.room_code}
                      {invite.room_name ? ` · ${invite.room_name}` : ""}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatInviteRange(invite.start_time, invite.end_time)}
                    </p>
                    <p className="text-sm text-muted-foreground">{invite.purpose}</p>
                    <Link
                      href={`/rooms/${encodeURIComponent(invite.room_code)}`}
                      className="mt-1 inline-block text-sm font-medium text-blue-600 hover:underline"
                    >
                      Raumdetails anzeigen
                    </Link>
                  </div>
                  <div className="flex flex-col gap-2 md:flex-row">
                    <Button
                      className="bg-green-600 hover:bg-green-700"
                      disabled={inviteActionCode === invite.invite_code}
                      onClick={() => handleInviteDecision(invite.invite_code, "accept")}
                    >
                      {inviteActionCode === invite.invite_code ? "Aktualisiere..." : "Annehmen"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={inviteActionCode === invite.invite_code}
                      onClick={() => handleInviteDecision(invite.invite_code, "decline")}
                    >
                      Ablehnen
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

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
                  <div className="mt-6">
                    <Link
                      href="/rooms"
                      className="inline-block px-6 py-2 rounded-lg bg-blue-600 text-white font-semibold shadow hover:bg-blue-700 transition-colors duration-200"
                    >
                      Räume finden
                    </Link>
                  </div>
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
                  <div className="mt-6">
                    <Link
                      href="/bookings"
                      className="inline-block px-6 py-2 rounded-lg bg-blue-600 text-white font-semibold shadow hover:bg-blue-700 transition-colors duration-200"
                    >
                      Zu Meine Buchungen
                    </Link>
                  </div>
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
                  <div className="mt-6">
                    <Link
                      href="/study-groups"
                      className="inline-block px-6 py-2 rounded-lg bg-blue-600 text-white font-semibold shadow hover:bg-blue-700 transition-colors duration-200"
                    >
                      Zu den Lerngruppen
                    </Link>
                  </div>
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
                  {isLoggedIn ? (
                    <Button
                      disabled
                      className="w-full bg-blue-100 text-blue-600 rounded-xl py-6 text-lg shadow-lg cursor-default"
                    >
                      Bereits eingeloggt
                    </Button>
                  ) : (
                    <Button
                      asChild
                      className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl py-6 text-lg shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
                    >
                      <Link href="/register?role=student">Als Student:in registrieren</Link>
                    </Button>
                  )}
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
                  {isLoggedIn ? (
                    <Button
                      disabled
                      className="w-full bg-blue-100 text-blue-600 rounded-xl py-6 text-lg shadow-lg cursor-default"
                    >
                      Bereits eingeloggt
                    </Button>
                  ) : (
                    <Button
                      asChild
                      className="w-full bg-blue-600 hover:bg-blue-700 rounded-xl py-6 text-lg shadow-lg shadow-blue-200 transition-all hover:translate-y-[-2px]"
                    >
                      <Link href="/register?role=faculty">Als Lehrende:r registrieren</Link>
                    </Button>
                  )}
                </CardFooter>
              </Card>
            </div>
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
              {isLoggedIn ? (
                <Button
                  disabled
                  size="lg"
                  variant="outline"
                  className="rounded-xl text-lg px-8 py-6 border-2 cursor-default text-white bg-blue-500 border-white/50"
                >
                  Bereits eingeloggt
                </Button>
              ) : (
                <Button
                  asChild
                  size="lg"
                  className="bg-white text-blue-600 hover:bg-blue-50 rounded-xl text-lg px-8 py-6 shadow-lg transition-all hover:translate-y-[-2px]"
                >
                  <Link href="/register">Jetzt registrieren</Link>
                </Button>
              )}
              <Button
                asChild
                size="lg"
                className="bg-white text-blue-600 hover:bg-blue-50 rounded-xl text-lg px-8 py-6 shadow-lg transition-all hover:translate-y-[-2px]"
              >
                <Link href="/rooms">Räume entdecken</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function formatInviteRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dateFormatter = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  const timeFormatter = new Intl.DateTimeFormat("de-DE", { timeStyle: "short" });
  return `${dateFormatter.format(start)}, ${timeFormatter.format(start)} - ${timeFormatter.format(end)}`;
}
