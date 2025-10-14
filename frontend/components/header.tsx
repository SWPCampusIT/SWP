"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Menu } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"
import { cn } from "@/lib/utils"

export default function Header() {
  const [isOpen, setIsOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)
  const [authLoaded, setAuthLoaded] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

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
                    <Button
                      className="w-full bg-blue-600 hover:bg-blue-700"
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                    >
                      {isLoggingOut ? "Abmelden..." : "Abmelden"}
                    </Button>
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
            <Button
              variant="ghost"
              className="font-medium text-gray-700 hover:text-blue-600 hover:bg-blue-50"
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              {isLoggingOut ? "Abmelden..." : "Abmelden"}
            </Button>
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
    </header>
  )
}
