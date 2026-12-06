'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Plug, RefreshCw, Unlink, Save } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

interface IntegrationItem {
  provider_key: string;
  category: string;
  display_name: string;
  description: string;
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'ERROR';
  source: string;
  config: Record<string, string>;
  masked_secrets: Record<string, string>;
  last_error: string | null;
  setup_instructions: string;
  fields: Array<{
    key: string;
    label: string;
    type: 'text' | 'password' | 'select' | 'url';
    placeholder?: string;
    options?: string[];
    secret?: boolean;
  }>;
}

export default function IntegrationsPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, Record<string, string>>>({});
  const [busyKey, setBusyKey] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/integrations');
      if (res.ok) {
        const d = await res.json();
        const list: IntegrationItem[] = d.integrations || [];
        setItems(list);
        const initDraft: Record<string, Record<string, string>> = {};
        for (const item of list) {
          initDraft[item.provider_key] = {
            ...item.config,
            ...item.masked_secrets,
          };
        }
        setDraftValues(initDraft);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function setField(providerKey: string, fieldKey: string, val: string) {
    setDraftValues((prev) => ({
      ...prev,
      [providerKey]: { ...(prev[providerKey] || {}), [fieldKey]: val },
    }));
  }

  async function saveIntegration(item: IntegrationItem) {
    setBusyKey(item.provider_key);
    try {
      const values = draftValues[item.provider_key] || {};
      const config: Record<string, string> = {};
      const secrets: Record<string, string> = {};
      for (const f of item.fields) {
        const v = values[f.key] ?? '';
        if (f.secret) {
          if (v && !v.includes('••••')) secrets[f.key] = v;
        } else {
          config[f.key] = v;
        }
      }

      const res = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider_key: item.provider_key, config, secrets }),
      });
      if (res.ok) {
        pushToast(`${item.display_name} Saved`, 'Credentials encrypted and stored server-side.', 'success');
        load();
      } else {
        const d = await res.json();
        pushToast('Save Failed', d.error, 'error');
      }
    } finally {
      setBusyKey('');
    }
  }

  async function testIntegration(providerKey: string, name: string) {
    setBusyKey(providerKey);
    try {
      const res = await fetch('/api/integrations/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider_key: providerKey }),
      });
      const d = await res.json();
      pushToast(
        d.ok ? `${name} Verified` : `${name} Test Failed`,
        d.message,
        d.ok ? 'success' : 'error'
      );
      load();
    } finally {
      setBusyKey('');
    }
  }

  async function disconnect(providerKey: string, name: string) {
    await fetch(`/api/integrations?providerKey=${providerKey}`, { method: 'DELETE' });
    pushToast(`${name} Disconnected`, 'Stored user credentials cleared.', 'info');
    load();
  }

  return (
    <AppShell
      title="API Connections & Integrations"
      subtitle="All credentials are encrypted on the backend and never exposed to client code. Unconfigured services show NOT CONNECTED."
    >
      {loading ? (
        <div className="glass-card rounded-2xl p-8 text-xs text-slate-400">Loading integrations...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {items.map((item) => (
            <div key={item.provider_key} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                      <Plug className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{item.display_name}</h3>
                      <p className="text-[11px] text-slate-400">{item.category} • Source: {item.source}</p>
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </div>

                <p className="text-xs text-slate-300/85">{item.description}</p>
                <p className="text-[11px] text-slate-400 bg-white/[0.03] p-2.5 rounded-xl border border-white/10">
                  Setup: {item.setup_instructions}
                </p>

                {item.last_error && (
                  <p className="text-[11px] text-rose-300 bg-rose-500/10 p-2 rounded-lg border border-rose-500/20">
                    {item.last_error}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {item.fields.map((f) => (
                    <div key={f.key}>
                      <label className="block text-[11px] text-slate-300 mb-1">{f.label}</label>
                      {f.type === 'select' ? (
                        <select
                          value={draftValues[item.provider_key]?.[f.key] || ''}
                          onChange={(e) => setField(item.provider_key, f.key, e.target.value)}
                          className="w-full glass-input rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          {(f.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={f.type === 'password' ? 'password' : 'text'}
                          value={draftValues[item.provider_key]?.[f.key] || ''}
                          onChange={(e) => setField(item.provider_key, f.key, e.target.value)}
                          placeholder={f.placeholder || ''}
                          className="w-full glass-input rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                <button
                  onClick={() => saveIntegration(item)}
                  disabled={busyKey === item.provider_key}
                  className="btn-gradient px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1"
                >
                  <Save className="w-3.5 h-3.5" /> Save & Connect
                </button>
                <button
                  onClick={() => testIntegration(item.provider_key, item.display_name)}
                  disabled={busyKey === item.provider_key}
                  className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Test Connection
                </button>
                {item.source === 'USER_CONFIG' && (
                  <button
                    onClick={() => disconnect(item.provider_key, item.display_name)}
                    className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 text-rose-300 ml-auto"
                  >
                    <Unlink className="w-3.5 h-3.5" /> Disconnect
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
