'use client';

import { useState } from 'react';
import { signOut } from '@/lib/auth';
import { useRows, useStatus } from '@/lib/store';
import { getTheme, setTheme, showToast, type Theme } from '@/lib/ui';
import type { User } from '@/lib/types';
import NutritionSetup from './NutritionSetup';
import { Credit, PageFrame } from './PageFrame';
import { SourcesEditor } from './Sources';
import { AboutVersion } from './Updates';
import { Choices, Sheet } from './ui';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="border-t border-line py-5"><h2 className="mb-3 text-lg font-medium">{title}</h2>{children}</section>;
}

export default function Settings({ user }: { user: User }) {
  const profile = useRows('nutrition_profiles')[0];
  const hasMoney = useRows('money_sources').some(s => s.kind === 'account');
  const status = useStatus();
  const [theme, pickTheme] = useState<Theme>(getTheme);
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const unsent = status.pending + status.rejected;

  return (
    <PageFrame>
      <div className="wrap pb-10">
        <h1 className="pb-4 text-2xl font-medium">Settings</h1>
        <Section title="Appearance">
          <Choices label="Theme" value={theme} onChange={t => { pickTheme(t); setTheme(t); }}
            options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </Section>
        {profile && (
          <Section title="Daily targets">
            <div className="flex items-center justify-between gap-3">
              <p className="tabular-nums">
                {profile.calTarget.toLocaleString('en-IN')} kcal
                <span className="block text-sm text-muted">Protein {profile.proteinTarget} g · Carbs {profile.carbTarget} g · Fat {profile.fatTarget} g</span>
              </p>
              <button className="btn-soft" onClick={() => setEditing(true)}>Edit</button>
            </div>
          </Section>
        )}
        {hasMoney && <Section title="Money sources"><SourcesEditor /></Section>}
        <Section title="Account">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0">{user.name ?? user.email}{user.name && <span className="block text-sm text-muted">{user.email}</span>}</p>
            <button className="btn-soft shrink-0" onClick={() => (unsent ? setLeaving(true) : void signOut(user))}>Sign out</button>
          </div>
        </Section>
        <Section title="About"><AboutVersion /><Credit className="mt-2" /></Section>
      </div>
      {editing && (
        <Sheet title="Daily targets" onClose={() => setEditing(false)}>
          <div className="pt-2"><NutritionSetup userId={user.id} profile={profile} onDone={() => { setEditing(false); showToast('Targets updated from today on'); }} /></div>
        </Sheet>
      )}
      {leaving && (
        <Sheet title="Sign out and lose changes?" onClose={() => setLeaving(false)}>
          <p className="pb-5 text-muted">
            {unsent} {unsent === 1 ? 'change has' : 'changes have'} not reached your account yet. Signing out removes this device’s copy for good.
            Reconnect and wait for “Saved” to keep them.
          </p>
          <div className="flex gap-3">
            <button className="btn-soft text-bad" onClick={() => void signOut(user)}>Sign out anyway</button>
            <button className="btn-main flex-1" onClick={() => setLeaving(false)}>Stay signed in</button>
          </div>
        </Sheet>
      )}
    </PageFrame>
  );
}
