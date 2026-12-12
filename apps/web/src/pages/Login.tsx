import type { Session } from '@fieldmate/shared';
import { useMutation } from '@tanstack/react-query';
import { login } from '../api.ts';

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const mutation = useMutation({
    mutationFn: (form: FormData) => login(String(form.get('email')), String(form.get('password'))),
    onSuccess: onLogin,
  });
  return (
    <main className="page login">
      <img src="/icon.svg" alt="" width={56} height={56} />
      <h1>FieldMate</h1>
      <form
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <label className="field">
          Email
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {mutation.error && (
          <p className="error" role="alert">
            {mutation.error.message}
          </p>
        )}
        <button className="button primary" disabled={mutation.isPending}>
          {mutation.isPending ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </main>
  );
}
