'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ResumeDocument from '@/ui/resume/ResumeDocument';
import Tracker from '@/ui/resume/Tracker';
import { useCallback, useEffect, useRef, useState } from 'react';

const SSH_HOST = 'ssh.pertermann.de';

export default function ResumeClient() {
  const [password, setPassword] = useState('');
  const [content, setContent] = useState<string | null>(null);
  const [visit, setVisit] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setLoading(true);

      try {
        const res = await fetch('/api/resume', {
          body: JSON.stringify({ password }),
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        });

        if (!res.ok) {
          const data = await res.json();
          setError(data.error || 'Fehler bei der Authentifizierung');
          setLoading(false);
          return;
        }

        const data = await res.json();
        setVisit(typeof data.visit === 'string' ? data.visit : '');
        setContent(data.content);
      } catch {
        setError('Netzwerkfehler');
      } finally {
        setLoading(false);
      }
    },
    [password],
  );

  if (content) {
    return (
      <>
        <ResumeDocument
          markdown={content}
          pdfHref={`/api/resume/pdf?v=${encodeURIComponent(visit)}`}
          sshHint={`ssh ${SSH_HOST}`}
        />
        {visit && <Tracker link="password" visit={visit} />}
      </>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center">
      <form
        className="flex w-full max-w-[260px] flex-col gap-3"
        onSubmit={handleSubmit}
      >
        <p className="text-muted-foreground mb-1 text-center text-sm">
          Passwort eingeben
        </p>
        <Input
          autoComplete="off"
          disabled={loading}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          ref={inputRef}
          type="password"
          value={password}
        />
        <Button disabled={loading || !password} type="submit">
          {loading ? '…' : 'Weiter'}
        </Button>
        {error && (
          <p className="text-destructive text-center text-sm">{error}</p>
        )}
      </form>
      <a
        className="text-muted-foreground hover:text-foreground mt-4 text-center text-xs underline underline-offset-2 transition-colors"
        href="mailto:contact@pertermann.de?subject=Passwort%20Anfrage%20f%C3%BCr%20Lebenslauf"
      >
        Passwort anfragen
      </a>
    </div>
  );
}
