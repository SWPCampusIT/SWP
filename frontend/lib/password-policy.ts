const POLICY_ENABLED = process.env.NEXT_PUBLIC_PASSWORD_POLICY_ENABLED !== "false";

export function validatePassword(password: string): string | null {
  if (!POLICY_ENABLED) {
    return null;
  }

  if (!password || password.length < 8) {
    return "Das Passwort muss mindestens 8 Zeichen lang sein.";
  }
  if (!/[A-Z]/.test(password)) {
    return "Mindestens ein Grossbuchstabe ist erforderlich.";
  }
  if (!/[a-z]/.test(password)) {
    return "Mindestens ein Kleinbuchstabe ist erforderlich.";
  }
  if (!/\d/.test(password)) {
    return "Mindestens eine Ziffer ist erforderlich.";
  }
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return "Mindestens ein Sonderzeichen ist erforderlich.";
  }
  return null;
}
