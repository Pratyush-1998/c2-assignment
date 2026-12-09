import { FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FormField } from "../components/ui/FormField";
import { Select } from "../components/ui/Select";
import { Input } from "../components/ui/Input";
import { useAuth } from "../context/AuthContext";
import { LOGIN_ROLES, type AccessTeam } from "../types/auth";

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [role, setRole] = useState<AccessTeam>("hr_key");
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(role, passcode);
      navigate(from, { replace: true });
    } catch {
      setError("Invalid role or passcode. Use the demo passwords from backend/.env.example.");
    } finally {
      setSubmitting(false);
    }
  };

  const selected = LOGIN_ROLES.find((item) => item.id === role);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-10">
      <Card className="w-full max-w-md" title="Sign in" description="Choose your access role. The server assigns document permissions from your login — not from this form alone.">
        <form className="space-y-5" onSubmit={onSubmit}>
          <FormField label="Role" htmlFor="login-role" required>
            <Select id="login-role" value={role} onChange={(event) => setRole(event.target.value as AccessTeam)}>
              {LOGIN_ROLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
          </FormField>
          {selected && <p className="text-sm text-slate-600">{selected.description}</p>}
          <FormField label="Passcode" htmlFor="login-passcode" required>
            <Input
              id="login-passcode"
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
              required
            />
          </FormField>
          {error && <Alert variant="error">{error}</Alert>}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </Card>
    </div>
  );
}